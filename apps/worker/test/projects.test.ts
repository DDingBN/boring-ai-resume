import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { getModelCallCount, resetModelCallCount } from "../src/model-calls";
import { createTestKeys, signAccessJwt } from "./jwt";

async function authed(path: string, init: RequestInit = {}) {
  const { privateKey, jwks } = await createTestKeys();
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

const markdown = `# 订单列表
## 本人已确认的贡献
本人定位长列表瓶颈并接入团队封装的虚拟滚动组件，未参与 SSE，无性能数字。
`;

describe("T006 project markdown", () => {
  beforeEach(async () => {
    resetModelCallCount();
    await env.DB.prepare("DELETE FROM projects").run();
  });

  it("uploads a project as disabled and does not call the model", async () => {
    const created = await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: "订单列表", markdown }),
    });
    expect(created.status).toBe(200);
    const body = await created.json();
    expect(body.data.enabled).toBe(false);
    expect(body.data.markdown).toContain("虚拟滚动组件");
    expect(getModelCallCount()).toBe(0);

    const listed = await authed("/api/projects");
    const listBody = await listed.json();
    expect(listBody.data).toHaveLength(1);
  });

  it("enables a project with enabled and revision, and ignores the old confirmContribution field", async () => {
    const created = await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: "订单列表", markdown }),
    });
    const project = (await created.json()).data;
    const enabled = await authed(`/api/projects/${project.id}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled: true, revision: project.revision }),
    });
    expect(enabled.status).toBe(200);
    const enabledBody = (await enabled.json()).data;
    expect(enabledBody.enabled).toBe(true);
    expect(getModelCallCount()).toBe(0);

    const disabled = await authed(`/api/projects/${project.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        enabled: false,
        confirmContribution: true,
        revision: enabledBody.revision,
      }),
    });
    expect(disabled.status).toBe(200);
    expect((await disabled.json()).data.enabled).toBe(false);
  });

  it("returns 409 when replacing markdown with a stale revision", async () => {
    const created = await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: "订单列表", markdown }),
    });
    const project = (await created.json()).data;
    const first = await authed(`/api/projects/${project.id}`, {
      method: "PATCH",
      body: JSON.stringify({ markdown: `${markdown}\n补充一行`, revision: project.revision }),
    });
    expect(first.status).toBe(200);
    const stale = await authed(`/api/projects/${project.id}`, {
      method: "PATCH",
      body: JSON.stringify({ markdown: "过期覆盖", revision: project.revision }),
    });
    expect(stale.status).toBe(409);
    const current = await authed("/api/projects");
    expect((await current.json()).data[0].markdown).toContain("补充一行");
  });

  it("rejects oversized markdown and empty names", async () => {
    const tooBig = await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: "过大项目", markdown: "字".repeat(200_000) }),
    });
    expect(tooBig.status).toBe(413);

    const emptyName = await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: "  ", markdown }),
    });
    expect(emptyName.status).toBe(400);
  });
});
