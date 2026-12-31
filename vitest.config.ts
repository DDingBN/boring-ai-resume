import { defineConfig } from "vitest/config";

// 根目录一次跑完共享纯函数测试和 Worker 集成测试。
// 共享包不依赖 Cloudflare 运行时，Worker 测试则进本地 D1 模拟环境。
export default defineConfig({
  test: {
    projects: [
      "packages/shared/vitest.config.ts",
      "apps/worker/vitest.config.ts",
      "apps/web/vitest.config.ts",
    ],
  },
});
