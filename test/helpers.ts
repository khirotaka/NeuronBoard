import { SELF } from "cloudflare:test";
import { TEST_BEARER_TOKEN } from "./constants";

const MCP_URL = "https://neuronboard.test/mcp";

/** Muse と同じ 2025 年版の流儀（ステートレスな streamable HTTP）で JSON-RPC を送る。 */
export async function rpc(body: unknown, init: { token?: string | null; protocolVersion?: string } = {}) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  const token = init.token === undefined ? TEST_BEARER_TOKEN : init.token;
  if (token !== null) {
    headers.authorization = `Bearer ${token}`;
  }
  if (init.protocolVersion) {
    headers["mcp-protocol-version"] = init.protocolVersion;
  }
  return SELF.fetch(MCP_URL, { method: "POST", headers, body: JSON.stringify(body) });
}

/** JSON でも SSE でも、最初の JSON-RPC メッセージを取り出す。 */
export async function readMessage(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if ((response.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const data = text
      .split("\n")
      .find((line) => line.startsWith("data:"))
      ?.slice("data:".length)
      .trim();
    if (!data) throw new Error(`no data frame in SSE body: ${text}`);
    return JSON.parse(data);
  }
  return JSON.parse(text);
}
