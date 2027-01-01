import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));

  return {
    plugins: [
      cloudflareTest({
        remoteBindings: false,
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          // 测试库与本地开发库隔离，每次测试文件使用独立 D1。
          d1Databases: ["DB"],
          bindings: {
            TEST_MIGRATIONS: migrations,
            AUTH_MODE: "access",
            OWNER_EMAIL: "owner@example.test",
            ACCESS_ISSUER: "https://example.cloudflareaccess.com",
            ACCESS_AUD: "test-audience",
            APP_ORIGIN: "https://resume.example.test",
            LOCAL_AUTH_SECRET: "local-dev-only-not-for-production",
            MODEL_MODE: "mock",
            DEEPSEEK_MODEL: "deepseek-chat",
            NOTION_MODE: "unconfigured",
          },
        },
      }),
    ],
    test: {
      name: "worker",
      setupFiles: ["./test/apply-migrations.ts"],
    },
  };
});
