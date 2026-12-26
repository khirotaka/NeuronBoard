import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { readMessage, rpc } from "./helpers";

describe("GET /health", () => {
  it("認証なしで ok を返す", async () => {
    const response = await SELF.fetch("https://neuronboard.test/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("/mcp の認証", () => {
  it("Authorization ヘッダーがなければ 401", async () => {
    const response = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { token: null });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
  });

  it("トークンが違えば 401", async () => {
    const response = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { token: "wrong" });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });
});

describe.each(["2025-11-25", "2025-06-18", "2025-03-26"])("2025 年版クライアント（%s）", (protocolVersion) => {
  it("initialize に応答する", async () => {
    const response = await rpc({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion,
        capabilities: {},
        clientInfo: { name: "test-client", version: "0.0.0" },
      },
    });
    expect(response.status).toBe(200);
    const message = await readMessage(response);
    expect(message).toMatchObject({
      id: 1,
      result: {
        protocolVersion,
        serverInfo: { name: "neuronboard" },
      },
    });
  });

  it("tools/list に ping・post・read_new が含まれる", async () => {
    const response = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { protocolVersion });
    expect(response.status).toBe(200);
    const message = await readMessage(response);
    const tools = (message.result as { tools: { name: string }[] }).tools;
    expect(tools.map((tool) => tool.name).sort()).toEqual(["ping", "post", "read_new"]);
  });

  it("ping が pong と echo を返す", async () => {
    const response = await rpc(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "ping", arguments: { message: "hello" } },
      },
      { protocolVersion },
    );
    expect(response.status).toBe(200);
    const message = await readMessage(response);
    const content = (message.result as { content: { type: string; text: string }[] }).content;
    const payload = JSON.parse(content[0]?.text ?? "{}");
    expect(payload).toMatchObject({ reply: "pong", echo: "hello" });
    expect(Date.parse(payload.server_time)).not.toBeNaN();
  });
});
