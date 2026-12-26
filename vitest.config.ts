import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { TEST_BEARER_TOKEN, TEST_BEARER_TOKEN_CLAUDE } from "./test/constants.ts";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          MCP_BEARER_TOKEN: TEST_BEARER_TOKEN,
          MCP_BEARER_TOKEN_CLAUDE: TEST_BEARER_TOKEN_CLAUDE,
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/apply-migrations.ts"],
  },
});
