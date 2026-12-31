import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { resumeSchema } from "@boring-ai-resume/shared";
import { getLastModelPayload, getModelCallCount, resetModelCallCount } from "../src/model-calls";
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

const body = resumeSchema.parse({
  schemaVersion: 1,
  basics: { name: "张三", phone: "13800138000", email: "zhangsan@example.test" },
  summary: "参与订单模块开发",
  skills: [{ id: "s1", text: "Vue3" }],
  education: [],
  work: [],
  projects: [],
  pageTarget: 2,
});

describe("T009 master resumes", () => {
  beforeEach(async () => {
    resetModelCallCount();
    await env.DB.prepare("DELETE FROM resumes").run();
    await env.DB.prepare("DELETE FROM projects").run();
    await env.DB.prepare("DELETE FROM profiles").run();
    await env.DB.prepare("DELETE FROM applications").run();
  });

  it("rejects corrupt JSON instead of sending it to the model as plain text", async () => {
    const response = await authed("/api/resumes/parse", {
      method: "POST",
      body: JSON.stringify({ text: "{ this is not json", source: "json" }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toBe("JSON 文件格式损坏，无法解析");
    expect(getModelCallCount()).toBe(0);
  });

  it("parses app JSON locally and does not call the model", async () => {
    const parsed = await authed("/api/resumes/parse", {
      method: "POST",
      body: JSON.stringify({ text: JSON.stringify(body), source: "json" }),
    });
    expect(parsed.status).toBe(200);
    const draft = (await parsed.json()).data;
    expect(draft.saved).toBe(false);
    expect(draft.resume.summary).toBe("参与订单模块开发");
    expect(getModelCallCount()).toBe(0);

    const listed = await authed("/api/resumes");
    expect((await listed.json()).data).toHaveLength(0);
  });

  it("parses proofread text with the mock model and still does not save", async () => {
    const parsed = await authed("/api/resumes/parse", {
      method: "POST",
      body: JSON.stringify({
        text: "示例科技 前端\n负责订单列表页面",
        source: "text",
      }),
    });
    expect(parsed.status).toBe(200);
    expect(getModelCallCount()).toBe(1);
    const listed = await authed("/api/resumes");
    expect((await listed.json()).data).toHaveLength(0);
  });

  it("does not send disabled or excluded projects to generate", async () => {
    const enabled = await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: "已确认项目",
        markdown: "本人定位长列表瓶颈并接入团队封装的虚拟滚动组件",
      }),
    });
    const enabledProject = (await enabled.json()).data;
    await authed(`/api/projects/${enabledProject.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        enabled: true,
        revision: enabledProject.revision,
      }),
    });

    await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: "停用项目",
        markdown: "这段停用材料绝不能发给模型 UNIQUE_DISABLED_TOKEN",
      }),
    });

    const excluded = await authed("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: "排除项目",
        markdown: "这段排除材料绝不能发给模型 UNIQUE_EXCLUDED_TOKEN",
      }),
    });
    const excludedProject = (await excluded.json()).data;
    await authed(`/api/projects/${excludedProject.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        enabled: true,
        revision: excludedProject.revision,
      }),
    });

    resetModelCallCount();
    const generated = await authed("/api/resumes/generate", {
      method: "POST",
      body: JSON.stringify({
        targetRole: "Vue 前端",
        pageTarget: 2,
        excludeIds: [excludedProject.id],
      }),
    });
    expect(generated.status).toBe(200);
    expect(getModelCallCount()).toBe(1);
    const draft = (await generated.json()).data;
    expect(draft.saved).toBe(false);
    expect(JSON.stringify(getLastModelPayload())).not.toContain("UNIQUE_DISABLED_TOKEN");
    expect(JSON.stringify(getLastModelPayload())).not.toContain("UNIQUE_EXCLUDED_TOKEN");
    expect(JSON.stringify(getLastModelPayload())).toContain("虚拟滚动组件");
  });

  it("marks the first master as default when the library has no default yet", async () => {
    const created = await authed("/api/resumes", {
      method: "POST",
      body: JSON.stringify({ name: "首份母版", body }),
    });
    expect(created.status).toBe(200);
    const resume = (await created.json()).data;
    expect(resume.isDefault).toBe(true);

    const listed = (await (await authed("/api/resumes")).json()).data as Array<{ id: string; isDefault: boolean }>;
    expect(listed).toHaveLength(1);
    expect(listed[0]?.isDefault).toBe(true);

    const second = await authed("/api/resumes", {
      method: "POST",
      body: JSON.stringify({ name: "第二份母版", body }),
    });
    expect((await second.json()).data.isDefault).toBe(false);
  });

  it("saves only after preview, then supports copy, rename, default and delete", async () => {
    const created = await authed("/api/resumes", {
      method: "POST",
      body: JSON.stringify({ name: "通用前端", body, isDefault: true }),
    });
    expect(created.status).toBe(200);
    const resume = (await created.json()).data;
    expect(resume.isDefault).toBe(true);

    const copied = await authed("/api/resumes", {
      method: "POST",
      body: JSON.stringify({ name: "通用前端 副本", body: resume.body, copyFromId: resume.id }),
    });
    expect(copied.status).toBe(200);
    const copy = (await copied.json()).data;
    expect(copy.id).not.toBe(resume.id);
    expect(getModelCallCount()).toBe(0);

    const renamed = await authed(`/api/resumes/${copy.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name: "投递用副本", revision: copy.revision }),
    });
    expect(renamed.status).toBe(200);

    const stale = await authed(`/api/resumes/${copy.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name: "过期改名", revision: copy.revision }),
    });
    expect(stale.status).toBe(409);

    const removed = await authed(`/api/resumes/${resume.id}`, { method: "DELETE" });
    expect(removed.status).toBe(200);
    const listed = await authed("/api/resumes");
    const names = ((await listed.json()).data as Array<{ name: string }>).map((item) => item.name);
    expect(names).toEqual(["投递用副本"]);
  });

  it("does not create an application when printing a master resume", async () => {
    const created = await authed("/api/resumes", {
      method: "POST",
      body: JSON.stringify({ name: "可打印母版", body }),
    });
    const resume = (await created.json()).data;
    const detail = await authed(`/api/resumes/${resume.id}`);
    expect(detail.status).toBe(200);
    const apps = await env.DB.prepare("SELECT COUNT(*) AS count FROM applications").first<{ count: number }>();
    expect(apps?.count ?? 0).toBe(0);
  });
});
