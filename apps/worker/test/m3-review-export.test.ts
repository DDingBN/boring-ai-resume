import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { beijingToday, resumeSchema } from "@boring-ai-resume/shared";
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

const resumeBody = resumeSchema.parse({
  schemaVersion: 1,
  basics: { name: "林示例", phone: "13800000000", email: "lin@example.test" },
  summary: "参与订单模块开发",
  skills: [{ id: "skill-vue", text: "Vue3" }],
  education: [],
  work: [],
  projects: [
    {
      id: "proj-order",
      title: "订单列表",
      bullets: [{ id: "proj-order-b1", text: "参与订单模块开发" }],
    },
  ],
  pageTarget: 2,
});

async function setupJob() {
  const projectRes = await authed("/api/projects", {
    method: "POST",
    body: JSON.stringify({
      name: "订单列表",
      markdown: "本人定位长列表瓶颈并接入团队封装的虚拟滚动组件，未参与 SSE，无性能数字。",
    }),
  });
  const project = (await projectRes.json()).data;
  await authed(`/api/projects/${project.id}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled: true, confirmContribution: true, revision: project.revision }),
  });
  const resume = (await (await authed("/api/resumes", {
    method: "POST",
    body: JSON.stringify({ name: "虚构母版", body: resumeBody }),
  })).json()).data;
  const job = (await (await authed("/api/jobs", {
    method: "POST",
    body: JSON.stringify({
      company: "示例科技",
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
  return { job, resume, draft };
}

describe("T014-T016 review, snapshot and application", () => {
  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM applications").run();
    await env.DB.prepare("DELETE FROM resume_versions").run();
    await env.DB.prepare("DELETE FROM drafts").run();
    await env.DB.prepare("DELETE FROM jobs").run();
    await env.DB.prepare("DELETE FROM resumes").run();
    await env.DB.prepare("DELETE FROM projects").run();
  });

  it("reports draft presence on the job so empty detail pages need not probe 404 routes", async () => {
    const created = (await (await authed("/api/jobs", {
      method: "POST",
      body: JSON.stringify({
        company: "空状态科技",
        title: "前端",
        jdText: "负责 Vue3 页面开发。",
      }),
    })).json()).data.job;
    const emptyDetail = (await (await authed(`/api/jobs/${created.id}`)).json()).data;
    expect(emptyDetail.hasDraft).toBe(false);
    expect(emptyDetail.appliedDate).toBeNull();
    expect((await authed(`/api/jobs/${created.id}/draft`)).status).toBe(404);
    expect((await authed(`/api/jobs/${created.id}/application`)).status).toBe(404);

    const { job } = await setupJob();
    const readyDetail = (await (await authed(`/api/jobs/${job.id}`)).json()).data;
    expect(readyDetail.hasDraft).toBe(true);
  });

  it("persists review decisions and rejects a stale draft revision", async () => {
    const { job, resume, draft } = await setupJob();
    const suggestionId = draft.suggestions[0]?.id;
    expect(suggestionId).toBeTruthy();

    const saved = await authed(`/api/jobs/${job.id}/draft`, {
      method: "PATCH",
      body: JSON.stringify({
        revision: draft.revision,
        decisions: { [suggestionId]: { state: "accepted" } },
      }),
    });
    expect(saved.status).toBe(200);
    const next = (await saved.json()).data;
    expect(next.preview.projects[0].bullets[0].text).toContain("虚拟滚动组件");

    const stale = await authed(`/api/jobs/${job.id}/draft`, {
      method: "PATCH",
      body: JSON.stringify({
        revision: draft.revision,
        decisions: { [suggestionId]: { state: "rejected" } },
      }),
    });
    expect(stale.status).toBe(409);
    expect((await stale.json()).error.message).toContain("草稿已被更新");

    const reread = (await (await authed(`/api/jobs/${job.id}/draft`)).json()).data;
    expect(reread.decisions[suggestionId].state).toBe("accepted");
    const master = (await (await authed(`/api/resumes/${resume.id}`)).json()).data;
    expect(master.body.projects[0].bullets[0].text).toBe("参与订单模块开发");
  });

  it("creates an immutable snapshot without creating an application", async () => {
    const { job, draft } = await setupJob();
    const created = await authed(`/api/jobs/${job.id}/versions`, {
      method: "POST",
      body: JSON.stringify({ draftRevision: draft.revision }),
    });
    expect(created.status).toBe(200);
    const version = (await created.json()).data;
    expect(version.versionNo).toBe(1);
    expect(version.body.summary).toBe("参与订单模块开发");

    const apps = await env.DB.prepare("SELECT COUNT(*) AS n FROM applications").first<{ n: number }>();
    expect(apps?.n).toBe(0);

    const listed = (await (await authed(`/api/jobs/${job.id}/versions`)).json()).data;
    expect(listed).toHaveLength(1);
    const again = (await (await authed(`/api/versions/${version.id}`)).json()).data;
    expect(again.versionNo).toBe(1);
    const listedAgain = (await (await authed(`/api/jobs/${job.id}/versions`)).json()).data;
    expect(listedAgain).toHaveLength(1);
  });

  it("binds application to V1 even after V2 exists and the master is deleted", async () => {
    const { job, resume, draft } = await setupJob();
    const v1 = (await (await authed(`/api/jobs/${job.id}/versions`, {
      method: "POST",
      body: JSON.stringify({ draftRevision: draft.revision }),
    })).json()).data;

    const suggestionId = draft.suggestions[0].id;
    const reviewed = (await (await authed(`/api/jobs/${job.id}/draft`, {
      method: "PATCH",
      body: JSON.stringify({
        revision: draft.revision,
        decisions: { [suggestionId]: { state: "accepted" } },
      }),
    })).json()).data;
    const v2 = (await (await authed(`/api/jobs/${job.id}/versions`, {
      method: "POST",
      body: JSON.stringify({ draftRevision: reviewed.revision }),
    })).json()).data;
    expect(v2.versionNo).toBe(2);
    expect(v2.body.projects[0].bullets[0].text).not.toBe(v1.body.projects[0].bullets[0].text);

    const otherJob = (await (await authed("/api/jobs", {
      method: "POST",
      body: JSON.stringify({ company: "另一家", title: "前端", jdText: "其他 JD" }),
    })).json()).data.job;
    const crossed = await authed(`/api/jobs/${otherJob.id}/application`, {
      method: "PUT",
      body: JSON.stringify({ versionId: v1.id, appliedDate: "2026-12-31" }),
    });
    expect(crossed.status).toBe(409);

    const applied = await authed(`/api/jobs/${job.id}/application`, {
      method: "PUT",
      body: JSON.stringify({ versionId: v1.id }),
    });
    expect(applied.status).toBe(200);
    const application = (await applied.json()).data;
    expect(application.versionId).toBe(v1.id);
    expect(application.appliedDate).toBe(beijingToday());
    expect(application.syncState).toBe("unconfigured");

    await authed(`/api/resumes/${resume.id}`, { method: "DELETE" });
    const restored = (await (await authed(`/api/versions/${v1.id}`)).json()).data;
    expect(restored.body.projects[0].bullets[0].text).toBe("参与订单模块开发");
    const jobDetail = (await (await authed(`/api/jobs/${job.id}`)).json()).data;
    expect(jobDetail.appliedDate).toBe(beijingToday());
  });
});
