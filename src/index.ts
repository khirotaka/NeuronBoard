import { createMcpHandler } from "@modelcontextprotocol/server";
import { verifyBearer } from "./auth";
import { createServer } from "./server";

// 2026-07-28 版と、2025 年版（Muse が使う 2025-11-25 / 2025-06-18 / 2025-03-26）の
// ステートレス配信の両方を、同じ factory から返す。
const mcp = createMcpHandler(() => createServer(), {
  onerror: (error) => console.error("mcp error", error),
});

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ status: "ok" });
    }

    if (url.pathname === "/mcp") {
      const auth = await verifyBearer(request, env.MCP_BEARER_TOKEN);
      if (!auth.ok) {
        return auth.response;
      }
      return mcp.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
