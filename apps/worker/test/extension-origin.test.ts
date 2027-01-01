import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createTestKeys, signAccessJwt } from "./jwt";

async function authed(path: string, origin: string, init: RequestInit = {}) {
  const { privateKey, jwks } = await createTestKeys();
  (env as { ACCESS_JWKS_JSON?: string }).ACCESS_JWKS_JSON = JSON.stringify(jwks);
  const token = await signAccessJwt(privateKey);
  const headers = new Headers(init.headers);
  headers.set("Cf-Access-Jwt-Assertion", token);
  headers.set("Origin", origin);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return exports.default.fetch(`https://resume.example.test${path}`, { ...init, headers });
}

describe("T018 extension origin for job save", () => {
  it("rejects a write from an unknown website origin", async () => {
    const response = await authed("/api/jobs", "https://evil.example.test", {
      method: "POST",
      body: JSON.stringify({
        company: "示例科技",
        title: "Vue 前端",
        jdText: "负责 Vue3 页面开发，了解 SSE。",
        source: "BOSS 直聘",
      }),
    });
    expect(response.status).toBe(403);
  });

  it("rejects a production-like extension origin that was not configured", async () => {
    const previous = env.AUTH_MODE;
    (env as { AUTH_MODE?: string }).AUTH_MODE = "access";
    const response = await authed("/api/jobs", "chrome-extension://unconfigured-extension-id", {
      method: "POST",
      body: JSON.stringify({
        company: "示例科技",
        title: "Vue 前端",
        jdText: "负责 Vue3 页面开发，了解 SSE。",
        source: "BOSS 直聘",
      }),
    });
    (env as { AUTH_MODE?: string }).AUTH_MODE = previous;
    expect(response.status).toBe(403);
  });
});
