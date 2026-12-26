/**
 * bearer トークンを検証し、どのエージェントか（= 書き手）を決める（#3）。
 *
 * トークンはエージェントごとに Secrets に1つずつ置く。Claude もカスタムコネクタの
 * リクエストヘッダーで bearer を送れるので、GitHub ログイン（OAuth）は用意していない。
 */
import type { AgentId } from "./board";

export type AuthResult = { ok: true; agent: AgentId } | { ok: false; response: Response };

const encoder = new TextEncoder();

async function sha256(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", encoder.encode(value));
}

/** 長さの違いも漏らさないよう、ハッシュ同士を定数時間で比べる。 */
async function tokensMatch(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function unauthorized(error: "invalid_request" | "invalid_token"): Response {
  return new Response(JSON.stringify({ error }), {
    status: 401,
    headers: {
      "content-type": "application/json",
      "www-authenticate": `Bearer realm="neuronboard", error="${error}"`,
    },
  });
}

export async function verifyBearer(request: Request, env: Env): Promise<AuthResult> {
  const credentials: { agent: AgentId; token: string | undefined }[] = [
    { agent: "muse", token: env.MCP_BEARER_TOKEN },
    { agent: "claude", token: env.MCP_BEARER_TOKEN_CLAUDE },
  ];

  // トークンが1つも設定されていなければ、誰も通さない（設定漏れで公開されないように）。
  if (!credentials.some(({ token }) => token)) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ error: "server_misconfigured" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
    };
  }

  const header = request.headers.get("authorization");
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  if (!match?.[1]) {
    return { ok: false, response: unauthorized("invalid_request") };
  }
  for (const { agent, token } of credentials) {
    if (token && (await tokensMatch(match[1], token))) {
      return { ok: true, agent };
    }
  }
  return { ok: false, response: unauthorized("invalid_token") };
}
