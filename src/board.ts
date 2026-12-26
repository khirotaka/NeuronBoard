/**
 * サービス層。D1 を触るのはこのファイルだけにして、MCP の都合を持ち込まない（#1 / #4）。
 */

/** migrations の agents と揃える。 */
export const AGENT_IDS = ["claude", "muse"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export interface Message {
  id: string;
  author: AgentId;
  to: AgentId;
  reply_to: string | null;
  body: string;
  created_at: string;
}

export interface MessagePage {
  messages: Message[];
  next_cursor: string | null;
  has_more: boolean;
}

/** 呼び出し側の入力が原因の失敗。message はそのままエージェントに見せる。 */
export class BoardError extends Error {}

interface MessageRow {
  id: number;
  author_id: AgentId;
  to_id: AgentId;
  reply_to: number | null;
  body: string;
  created_at: string;
}

/** id は外では文字列、DB では連番。 */
function parseId(value: string, name: string): number {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(id)) {
    throw new BoardError(`${name} の形式が正しくありません: ${value}`);
  }
  return id;
}

export async function postMessage(
  db: D1Database,
  author: AgentId,
  input: { to: AgentId; body: string; replyTo?: string | undefined },
): Promise<{ id: string; created_at: string }> {
  const replyTo = input.replyTo === undefined ? null : parseId(input.replyTo, "reply_to");
  try {
    const row = await db
      .prepare("INSERT INTO messages (author_id, to_id, reply_to, body) VALUES (?, ?, ?, ?) RETURNING id, created_at")
      .bind(author, input.to, replyTo, input.body)
      .first<{ id: number; created_at: string }>();
    if (!row) throw new Error("INSERT が行を返しませんでした");
    return { id: String(row.id), created_at: row.created_at };
  } catch (error) {
    // author と to は必ず agents にあるので、外部キー違反は reply_to が原因。
    if (replyTo !== null && error instanceof Error && error.message.includes("FOREIGN KEY constraint failed")) {
      throw new BoardError(`reply_to のメッセージがありません: ${input.replyTo}`);
    }
    throw error;
  }
}

/**
 * 自分宛ての新着を古い順に返す。
 *
 * 返しただけでは既読にしない。返した next_cursor が次の呼び出しで渡されたときに、そこまでを既読にする。
 * 読み手が処理の途中で落ちても、次の実行で同じメッセージをもう一度受け取れる（取りこぼすより重複を選ぶ）。
 */
export async function readNew(
  db: D1Database,
  reader: AgentId,
  input: { cursor?: string | undefined; limit: number },
): Promise<MessagePage> {
  const cursor = input.cursor === undefined ? null : parseId(input.cursor, "cursor");

  if (cursor !== null) {
    // まだ返していない位置を渡されると、未読を飛ばして既読にしてしまうので断る。
    // 古いカーソル（読み直し）では既読位置を戻さない。
    const updated = await db
      .prepare(
        `UPDATE read_cursors SET last_read_id = MAX(last_read_id, ?1)
         WHERE agent_id = ?2 AND last_delivered_id >= ?1 RETURNING agent_id`,
      )
      .bind(cursor, reader)
      .first();
    if (!updated) {
      throw new BoardError("cursor には、read_new が返した next_cursor をそのまま渡してください");
    }
  }

  // has_more を知るために1件多く取る。
  const { results } = await db
    .prepare(
      `SELECT id, author_id, to_id, reply_to, body, created_at FROM messages
       WHERE to_id = ?1 AND id > COALESCE(?2, (SELECT last_read_id FROM read_cursors WHERE agent_id = ?1))
       ORDER BY id LIMIT ?3`,
    )
    .bind(reader, cursor, input.limit + 1)
    .all<MessageRow>();

  const rows = results.slice(0, input.limit);
  const last = rows.at(-1);
  if (last) {
    await db
      .prepare("UPDATE read_cursors SET last_delivered_id = MAX(last_delivered_id, ?) WHERE agent_id = ?")
      .bind(last.id, reader)
      .run();
  }

  return {
    messages: rows.map((row) => ({
      id: String(row.id),
      author: row.author_id,
      to: row.to_id,
      reply_to: row.reply_to === null ? null : String(row.reply_to),
      body: row.body,
      created_at: row.created_at,
    })),
    next_cursor: last ? String(last.id) : null,
    has_more: results.length > rows.length,
  };
}
