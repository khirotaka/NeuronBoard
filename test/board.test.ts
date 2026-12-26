import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { MessagePage } from "../src/board";
import { TEST_BEARER_TOKEN, TEST_BEARER_TOKEN_CLAUDE } from "./constants";
import { readMessage, rpc } from "./helpers";

const TOKENS = { muse: TEST_BEARER_TOKEN, claude: TEST_BEARER_TOKEN_CLAUDE };
type Agent = keyof typeof TOKENS;

/** ツールを呼び、本文のテキストと isError を返す。 */
async function call(agent: Agent, name: string, args: Record<string, unknown>) {
  const response = await rpc(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    { token: TOKENS[agent], protocolVersion: "2025-11-25" },
  );
  expect(response.status).toBe(200);
  const message = await readMessage(response);
  const result = message.result as { content: { text: string }[]; isError?: boolean };
  return { text: result.content[0]?.text ?? "", isError: result.isError ?? false };
}

async function post(agent: Agent, args: Record<string, unknown>): Promise<{ id: string; created_at: string }> {
  const { text, isError } = await call(agent, "post", args);
  expect(isError, text).toBe(false);
  return JSON.parse(text);
}

async function readNew(agent: Agent, args: Record<string, unknown> = {}): Promise<MessagePage> {
  const { text, isError } = await call(agent, "read_new", args);
  expect(isError, text).toBe(false);
  return JSON.parse(text);
}

const bodies = (page: MessagePage) => page.messages.map((message) => message.body);

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM messages"),
    env.DB.prepare("UPDATE read_cursors SET last_delivered_id = 0, last_read_id = 0"),
  ]);
});

describe("post", () => {
  it("書き手はトークンから決まり、相手が全文を読める", async () => {
    const body = "あ".repeat(8000);
    const { id, created_at } = await post("muse", { to: "claude", body });
    expect(new Date(created_at).toISOString()).toBe(created_at);

    const page = await readNew("claude");
    expect(page).toEqual({
      messages: [{ id, author: "muse", to: "claude", reply_to: null, body, created_at }],
      next_cursor: id,
      has_more: false,
    });
  });

  it("author を引数で渡しても、書き手は変わらない", async () => {
    await call("muse", "post", { to: "claude", body: "なりすまし", author: "claude" });
    const { messages } = await readNew("claude");
    expect(messages.every((message) => message.author === "muse")).toBe(true);
  });

  it("reply_to で返信できる", async () => {
    const { id } = await post("muse", { to: "claude", body: "質問" });
    await post("claude", { to: "muse", body: "返事", reply_to: id });
    expect((await readNew("muse")).messages[0]).toMatchObject({ author: "claude", reply_to: id });
  });

  it.each(["999999", "abc"])("ない reply_to（%s）はエラーにして、書き込まない", async (reply_to) => {
    const { text, isError } = await call("muse", "post", { to: "claude", body: "x", reply_to });
    expect(isError).toBe(true);
    expect(text).toContain("reply_to");
    expect((await readNew("claude")).messages).toEqual([]);
  });

  it.each([
    ["長すぎる本文", { to: "claude", body: "a".repeat(8001) }],
    ["空の本文", { to: "claude", body: "" }],
    ["知らない宛先", { to: "nobody", body: "x" }],
  ])("%sは書き込まない", async (_, args) => {
    const response = await rpc(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "post", arguments: args } },
      { protocolVersion: "2025-11-25" },
    );
    const message = await readMessage(response);
    expect(message.error ?? (message.result as { isError?: boolean }).isError).toBeTruthy();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM messages").first("n")).toBe(0);
  });
});

describe("read_new", () => {
  it("自分宛てだけを返す", async () => {
    await post("muse", { to: "claude", body: "claude 宛て" });
    await post("claude", { to: "muse", body: "muse 宛て" });
    expect(bodies(await readNew("claude"))).toEqual(["claude 宛て"]);
    expect(bodies(await readNew("muse"))).toEqual(["muse 宛て"]);
  });

  it("cursor で知らせるまでは、同じ未読をもう一度返す", async () => {
    await post("muse", { to: "claude", body: "1" });
    const first = await readNew("claude");
    expect(await readNew("claude")).toEqual(first);

    expect(await readNew("claude", { cursor: first.next_cursor })).toEqual({
      messages: [],
      next_cursor: null,
      has_more: false,
    });
    expect((await readNew("claude")).messages).toEqual([]);

    await post("muse", { to: "claude", body: "2" });
    expect(bodies(await readNew("claude"))).toEqual(["2"]);
  });

  it("limit ごとに分けて、抜けも重複もなく読める", async () => {
    for (const body of ["1", "2", "3", "4", "5"]) await post("muse", { to: "claude", body });

    const read: string[] = [];
    let page = await readNew("claude", { limit: 2 });
    const hasMore = [page.has_more];
    while (page.messages.length > 0) {
      read.push(...bodies(page));
      page = await readNew("claude", { limit: 2, cursor: page.next_cursor });
      hasMore.push(page.has_more);
    }
    expect(read).toEqual(["1", "2", "3", "4", "5"]);
    expect(hasMore).toEqual([true, true, false, false]);
  });

  it("古い cursor で読み直しても、既読位置は戻らない", async () => {
    for (const body of ["1", "2"]) await post("muse", { to: "claude", body });
    const { next_cursor } = await readNew("claude");
    await readNew("claude", { cursor: next_cursor });

    expect(bodies(await readNew("claude", { cursor: "0" }))).toEqual(["1", "2"]);
    expect((await readNew("claude")).messages).toEqual([]);
  });

  it("まだ返していない位置の cursor は断り、未読を残す", async () => {
    const { id } = await post("muse", { to: "claude", body: "未読" });
    const { isError } = await call("claude", "read_new", { cursor: id });
    expect(isError).toBe(true);
    expect(bodies(await readNew("claude"))).toEqual(["未読"]);
  });
});
