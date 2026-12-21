// wrangler.jsonc に書かない Secrets の型。wrangler types の生成物（worker-configuration.d.ts）に足す。
interface Env {
  /** /mcp の bearer トークン。Cloudflare ダッシュボードの Secret（ローカルは .dev.vars）で設定する。 */
  MCP_BEARER_TOKEN?: string;
}
