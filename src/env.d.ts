// wrangler.jsonc に書かない Secrets の型。wrangler types の生成物（worker-configuration.d.ts）に足す。
interface Env {
  // /mcp の bearer トークン。Cloudflare ダッシュボードの Secret（ローカルは .dev.vars）で設定する。
  /** Muse 用。 */
  MCP_BEARER_TOKEN?: string;
  /** Claude 用。未設定なら Claude としては接続できない。 */
  MCP_BEARER_TOKEN_CLAUDE?: string;
}
