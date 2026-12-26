import { createMcpHandler } from "@modelcontextprotocol/server";
import { verifyBearer } from "./auth";
import { createServer } from "./server";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ status: "ok" });
    }

    if (url.pathname === "/mcp") {
      const auth = await verifyBearer(request, env);
      if (!auth.ok) {
        return auth.response;
      }
      // 2026-07-28 版と、2025 年版（Muse が使う 2025-11-25 / 2025-06-18 / 2025-03-26）の
      // ステートレス配信の両方を、同じ factory から返す。書き手がリクエストごとに決まるので、毎回作る。
      const mcp = createMcpHandler(() => createServer({ db: env.DB, agent: auth.agent }), {
        onerror: (error) => console.error("mcp error", error),
      });
      return mcp.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
