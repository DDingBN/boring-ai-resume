import { env, exports } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestKeys, signAccessJwt } from "./jwt";

async function authed(path: string, init: RequestInit = {}) {
  const { privateKey, jwks } = await createTestKeys();
  // 测试进程把公钥交给 Worker，避免访问真实 Cloudflare 证书地址。
  (env as { ACCESS_JWKS_JSON?: string }).ACCESS_JWKS_JSON = JSON.stringify(jwks);
  const token = await signAccessJwt(privateKey);
  const headers = new Headers(init.headers);
  headers.set("Cf-Access-Jwt-Assertion", token);
  headers.set("Origin", "https://resume.example.test");
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return exports.default.fetch(`https://resume.example.test${path}`, { ...init, headers });
}

describe("T002 profile schema and revision", () => {
  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM profiles").run();
    await env.DB.prepare("DELETE FROM jobs").run();
  });

  it("initializes an empty profile on a new database", async () => {
    const response = await authed("/api/profile");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.revision).toBe(0);
    expect(body.data.basics.name).toBe("");
  });

  it("rejects illegal email, phone and javascript links with 400 JSON", async () => {
    const response = await authed("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        basics: {
          name: "张三",
          email: "not-an-email",
          phone: "not-a-phone",
          links: ["javascript:alert(1)"],
        },
        education: [],
        work: [],
        revision: 0,
      }),
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type") ?? "").toContain("application/json");
    const body = await response.json();
    expect(body.error.code).toBe("invalid_input");
    expect(body.error.message).toMatch(/邮箱|电话|链接/);

    const current = await authed("/api/profile");
    const saved = await current.json();
    expect(saved.data.basics.email ?? "").toBe("");
    expect(saved.data.revision).toBe(0);
  });

  it("rejects invalid profile input", async () => {
    const response = await authed("/api/profile", {
      method: "PUT",
      body: JSON.stringify({ basics: { name: "测试用户" } }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("invalid_input");
  });

  it("returns 409 when writing with a stale revision", async () => {
    const first = await authed("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        basics: { name: "测试用户" },
        education: [],
        work: [],
        revision: 0,
      }),
    });
    expect(first.status).toBe(200);
    const saved = await first.json();
    expect(saved.data.revision).toBe(1);

    const stale = await authed("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        basics: { name: "过期写入" },
        education: [],
        work: [],
        revision: 0,
      }),
    });
    expect(stale.status).toBe(409);

    const current = await authed("/api/profile");
    const body = await current.json();
    expect(body.data.basics.name).toBe("测试用户");
  });

  it("lets only one of two overlapping writes with the same revision succeed", async () => {
    const { privateKey, jwks } = await createTestKeys();
    (env as { ACCESS_JWKS_JSON?: string }).ACCESS_JWKS_JSON = JSON.stringify(jwks);
    const token = await signAccessJwt(privateKey);
    const put = (name: string) =>
      exports.default.fetch("https://resume.example.test/api/profile", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          Origin: "https://resume.example.test",
          "Cf-Access-Jwt-Assertion": token,
        },
        body: JSON.stringify({
          basics: { name },
          education: [],
          work: [],
          revision: 0,
        }),
      });
    const [first, second] = await Promise.all([put("并发甲"), put("并发乙")]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);

    const current = await authed("/api/profile");
    const body = await current.json();
    expect(["并发甲", "并发乙"]).toContain(body.data.basics.name);
    expect(body.data.revision).toBe(1);
  });

  it("keeps existing rows when migrations run again", async () => {
    await env.DB.prepare(
      "INSERT INTO jobs (id, company, title, jd_text, jd_revision, revision, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1, ?, ?)",
    )
      .bind("job-keep", "示例科技", "Vue 前端", "虚构 JD", "2026-12-31T00:00:00.000Z", "2026-12-31T00:00:00.000Z")
      .run();

    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

    const row = await env.DB.prepare("SELECT company FROM jobs WHERE id = ?").bind("job-keep").first<{ company: string }>();
    expect(row?.company).toBe("示例科技");
  });
});
