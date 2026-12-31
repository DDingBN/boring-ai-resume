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

const reliableJob = {
  company: "示例科技",
  title: "Vue 前端",
  jdText: "负责 Vue3 页面开发，了解 SSE。",
  source: "boss",
  sourceUrl: "https://www.zhipin.com/job_detail/demoVue001.html?lid=aaa",
};

describe("T004 job save and dedupe", () => {
  beforeEach(async () => {
    resetModelCallCount();
    await env.DB.prepare("DELETE FROM jobs").run();
  });

  it("saves a job without calling the model and keeps it after reread", async () => {
    resetModelCallCount();
    const created = await authed("/api/jobs", {
      method: "POST",
      body: JSON.stringify(reliableJob),
    });
    expect(created.status).toBe(200);
    const body = await created.json();
    expect(body.data.duplicate).toBe(false);
    expect(getModelCallCount()).toBe(0);

    const listed = await authed("/api/jobs");
    const listBody = await listed.json();
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0].company).toBe("示例科技");

    const detail = await authed(`/api/jobs/${body.data.job.id}`);
    const detailBody = await detail.json();
    expect(detailBody.data.jdText).toContain("Vue3");
    expect(getModelCallCount()).toBe(0);
  });

  it("reuses the same reliable job id instead of inserting a second row", async () => {
    const first = await authed("/api/jobs", { method: "POST", body: JSON.stringify(reliableJob) });
    const firstBody = await first.json();
    const second = await authed("/api/jobs", {
      method: "POST",
      body: JSON.stringify({
        ...reliableJob,
        sourceUrl: "https://www.zhipin.com/job_detail/demoVue001.html?utm_source=share",
      }),
    });
    const secondBody = await second.json();
    expect(secondBody.data.duplicate).toBe(true);
    expect(secondBody.data.job.id).toBe(firstBody.data.job.id);

    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs").first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it("does not merge two manual jobs that only share company and title", async () => {
    const payload = {
      company: "示例科技",
      title: "Vue 前端",
      jdText: "负责 Vue3 页面开发，了解 SSE。",
      source: "manual",
    };
    await authed("/api/jobs", { method: "POST", body: JSON.stringify(payload) });
    await authed("/api/jobs", { method: "POST", body: JSON.stringify(payload) });
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs").first<{ n: number }>();
    expect(count?.n).toBe(2);
  });

  it("returns 409 when a stale job revision tries to overwrite a newer write", async () => {
    const created = await authed("/api/jobs", { method: "POST", body: JSON.stringify(reliableJob) });
    const job = (await created.json()).data.job;
    const first = await authed(`/api/jobs/${job.id}`, {
      method: "PATCH",
      body: JSON.stringify({ title: "Vue 前端工程师", revision: job.revision }),
    });
    expect(first.status).toBe(200);

    const stale = await authed(`/api/jobs/${job.id}`, {
      method: "PATCH",
      body: JSON.stringify({ title: "过期岗位名", revision: job.revision }),
    });
    expect(stale.status).toBe(409);

    const detail = await authed(`/api/jobs/${job.id}`);
    expect((await detail.json()).data.title).toBe("Vue 前端工程师");
  });

  it("rejects illegal source URLs with JSON 400 and does not insert a row", async () => {
    for (const sourceUrl of ["not-a-url", "javascript:alert(1)"]) {
      const response = await authed("/api/jobs", {
        method: "POST",
        body: JSON.stringify({
          company: "示例科技",
          title: "Vue 前端",
          jdText: "负责 Vue3 页面开发，了解 SSE。",
          sourceUrl,
        }),
      });
      expect(response.status, sourceUrl).toBe(400);
      const body = await response.json();
      expect(body.error.code).toBe("invalid_input");
      expect(body.error.message).toContain("来源链接");
    }
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs").first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it("returns a field-specific message when required job fields are blank", async () => {
    const response = await authed("/api/jobs", {
      method: "POST",
      body: JSON.stringify({ company: "  ", title: "", jdText: "   " }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toMatch(/公司|岗位|JD/);
    expect(body.error.message).not.toBe("岗位信息不完整或格式不正确");
  });
});
