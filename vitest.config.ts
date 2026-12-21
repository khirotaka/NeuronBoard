import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { TEST_BEARER_TOKEN } from "./test/constants.ts";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: { MCP_BEARER_TOKEN: TEST_BEARER_TOKEN },
      },
    }),
  ],
});
