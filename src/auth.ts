/**
 * bearer トークンの検証。
 *
 * 今は ping 検証（#7）用に、Secrets の MCP_BEARER_TOKEN 1つと照合するだけ。
 * 本実装（#3）では DB のトークンハッシュと照合し、書き手（agent）を決める。
 */

export type AuthResult = { ok: true } | { ok: false; response: Response };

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

export async function verifyBearer(request: Request, expected: string | undefined): Promise<AuthResult> {
  // トークンが未設定なら、誰も通さない（設定漏れで公開されないように）。
  if (!expected) {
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
  if (!(await tokensMatch(match[1], expected))) {
    return { ok: false, response: unauthorized("invalid_token") };
  }
  return { ok: true };
}
