import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  retries: 0,
  // 全部 E2E 共用一个本地单用户 D1。profile 只有一行，并行 worker 会互相覆盖。
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: "http://127.0.0.1:8787",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: "http://127.0.0.1:8787/login",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
