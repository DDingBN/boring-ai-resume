import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resumeSchema } from "@boring-ai-resume/shared";
import { getMockNotionStats, listMockNotionPages, resetMockNotion } from "../src/notion/mock-store";
import { createTestKeys, signAccessJwt } from "./jwt";

const resumeBody = resumeSchema.parse({
  schemaVersion: 1,
  basics: { name: "林示例" },
  summary: "参与订单模块开发",
  skills: [{ id: "skill-vue", text: "Vue3" }],
  education: [],
  work: [],
  projects: [{ id: "proj-order", title: "订单列表", bullets: [{ id: "proj-order-b1", text: "参与订单模块开发" }] }],
  pageTarget: 2,
});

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

describe("T019 mock timeout can be resolved after核对", () => {
  beforeEach(async () => {
    (env as { NOTION_MODE?: string }).NOTION_MODE = "mock";
    resetMockNotion();
    await env.DB.prepare("DELETE FROM applications").run();
    await env.DB.prepare("DELETE FROM resume_versions").run();
    await env.DB.prepare("DELETE FROM drafts").run();
    await env.DB.prepare("DELETE FROM jobs").run();
    await env.DB.prepare("DELETE FROM resumes").run();
  });

  afterEach(() => {
    (env as { NOTION_MODE?: string }).NOTION_MODE = "unconfigured";
    resetMockNotion();
  });

  it("lets the user confirm create after the first mock timeout", async () => {
    const resume = (await (await authed("/api/resumes", {
      method: "POST",
      body: JSON.stringify({ name: "虚构母版", body: resumeBody, isDefault: true }),
    })).json()).data;
    const job = (await (await authed("/api/jobs", {
      method: "POST",
      body: JSON.stringify({
        company: "同步超时科技",
        title: "Vue 前端",
        jdText: "负责 Vue3 页面开发，了解 SSE。",
      }),
    })).json()).data.job;
    await authed(`/api/jobs/${job.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: job.jdRevision }),
    });
    const draft = (await (await authed(`/api/jobs/${job.id}/tailor`, {
      method: "POST",
      body: JSON.stringify({
        resumeId: resume.id,
        resumeRevision: resume.revision,
        jdRevision: job.jdRevision,
      }),
    })).json()).data;
    const version = (await (await authed(`/api/jobs/${job.id}/versions`, {
      method: "POST",
      body: JSON.stringify({ draftRevision: draft.revision }),
    })).json()).data;
    const application = (await (await authed(`/api/jobs/${job.id}/application`, {
      method: "PUT",
      body: JSON.stringify({ versionId: version.id, appliedDate: "2026-12-31" }),
    })).json()).data;

    const timedOut = (await (await authed(`/api/applications/${application.id}/sync`, {
      method: "POST",
      body: JSON.stringify({ revision: application.revision }),
    })).json()).data;
    expect(timedOut.syncState).toBe("needs_check");
    expect(getMockNotionStats().createCount).toBe(0);

    const recheck = (await (await authed(`/api/applications/${application.id}/sync`, {
      method: "POST",
      body: JSON.stringify({ revision: timedOut.revision }),
    })).json()).data;
    expect(recheck.syncState).toBe("needs_check");
    expect(listMockNotionPages()).toHaveLength(0);

    const created = (await (await authed(`/api/applications/${application.id}/sync`, {
      method: "POST",
      body: JSON.stringify({ revision: recheck.revision, resolution: { action: "create" } }),
    })).json()).data;
    expect(created.syncState).toBe("synced");
    expect(getMockNotionStats().createCount).toBe(1);
    expect(listMockNotionPages()).toHaveLength(1);
  });
});
