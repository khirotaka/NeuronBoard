import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export const SERVER_INFO = {
  name: "neuronboard",
  version: "0.0.0",
} as const;

/**
 * リクエストごとに新しい McpServer を作る（ステートレス。Muse は実行ごとに接続し直すため、#2 / #7）。
 * post / read_new（#2）はここに足していく。
 */
export function createServer(): McpServer {
  const server = new McpServer(SERVER_INFO);

  server.registerTool(
    "ping",
    {
      title: "Ping",
      description: "接続確認用。pong とサーバー時刻を返す。message を渡すとそのまま返す。",
      inputSchema: z.object({
        message: z.string().max(1000).optional().describe("そのまま返す文字列（任意）"),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ message }) => {
      const result = {
        reply: "pong",
        server_time: new Date().toISOString(),
        ...(message === undefined ? {} : { echo: message }),
      };
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  return server;
}
