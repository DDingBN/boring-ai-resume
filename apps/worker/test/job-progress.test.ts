import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { resumeSchema } from "@boring-ai-resume/shared";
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
  basics: { name: "林示例" },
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

async function createJob(company: string) {
  const created = await authed("/api/jobs", {
    method: "POST",
    body: JSON.stringify({
      company,
      title: "Vue 前端",
      jdText: "负责 Vue3 页面开发，了解 SSE。",
    }),
  });
  return (await created.json()).data.job as { id: string; jdRevision: number; revision: number };
}

async function enableProject() {
  const created = await authed("/api/projects", {
    method: "POST",
    body: JSON.stringify({
      name: "订单列表",
      markdown: "本人定位长列表瓶颈并接入团队封装的虚拟滚动组件，未参与 SSE，无性能数字。",
    }),
  });
  const project = (await created.json()).data;
  await authed(`/api/projects/${project.id}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled: true, revision: project.revision }),
  });
}

async function createResume() {
  return (await (
    await authed("/api/resumes", {
      method: "POST",
      body: JSON.stringify({ name: "虚构母版", body: resumeBody }),
    })
  ).json()).data as { id: string; revision: number };
}

describe("job aggregation and derived progress", () => {
  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM applications").run();
    await env.DB.prepare("DELETE FROM resume_versions").run();
    await env.DB.prepare("DELETE FROM drafts").run();
    await env.DB.prepare("DELETE FROM jobs").run();
    await env.DB.prepare("DELETE FROM resumes").run();
    await env.DB.prepare("DELETE FROM projects").run();
  });

  it("returns pending_analysis aggregation fields on list, detail, create and patch", async () => {
    const job = await createJob("聚合科技");
    expect(job).toMatchObject({
      pendingSuggestionCount: 0,
      suggestionCount: 0,
      draftStale: false,
      latestVersionNo: null,
      application: null,
      progressStatus: "pending_analysis",
      hasDraft: false,
      appliedDate: null,
    });

    const listed = (await (await authed("/api/jobs")).json()).data[0];
    expect(listed.progressStatus).toBe("pending_analysis");
    expect(listed.pendingSuggestionCount).toBe(0);

    const patched = (await (
      await authed(`/api/jobs/${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({ salary: "14-20K", city: "上海", revision: job.revision }),
      })
    ).json()).data;
    expect(patched.progressStatus).toBe("pending_analysis");
    expect(patched.salary).toBe("14-20K");
    expect(patched.city).toBe("上海");
  });

  it("derives the seven statuses in priority order without storing a status column", async () => {
    await enableProject();
    const resume = await createResume();

    const pending = await createJob("待分析科技");
    expect((await (await authed(`/api/jobs/${pending.id}`)).json()).data.progressStatus).toBe("pending_analysis");

    const analyzed = await createJob("已分析科技");
    await authed(`/api/jobs/${analyzed.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: analyzed.jdRevision }),
    });
    expect((await (await authed(`/api/jobs/${analyzed.id}`)).json()).data.progressStatus).toBe("analyzed");

    const stale = await createJob("过期科技");
    await authed(`/api/jobs/${stale.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: stale.jdRevision }),
    });
    const staleDetail = (await (await authed(`/api/jobs/${stale.id}`)).json()).data;
    await authed(`/api/jobs/${stale.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        jdText: "负责 Vue3 页面开发，了解 SSE，并支持移动端。",
        revision: staleDetail.revision,
        confirmJdUpdate: true,
      }),
    });
    const staleAfter = (await (await authed(`/api/jobs/${stale.id}`)).json()).data;
    expect(staleAfter.analysisStale).toBe(true);
    expect(staleAfter.progressStatus).toBe("analysis_stale");

    const reviewing = await createJob("审核科技");
    await authed(`/api/jobs/${reviewing.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: reviewing.jdRevision }),
    });
    const reviewingDraft = (await (
      await authed(`/api/jobs/${reviewing.id}/tailor`, {
        method: "POST",
        body: JSON.stringify({
          resumeId: resume.id,
          resumeRevision: resume.revision,
          jdRevision: reviewing.jdRevision,
        }),
      })
    ).json()).data;
    const reviewingDetail = (await (await authed(`/api/jobs/${reviewing.id}`)).json()).data;
    expect(reviewingDetail.hasDraft).toBe(true);
    expect(reviewingDetail.suggestionCount).toBe(reviewingDraft.suggestions.length);
    expect(reviewingDetail.pendingSuggestionCount).toBe(reviewingDraft.suggestions.length);
    expect(reviewingDetail.progressStatus).toBe(reviewingDraft.suggestions.length > 0 ? "reviewing" : "ready_to_export");

    if (reviewingDraft.suggestions[0]) {
      const decisions = Object.fromEntries(
        reviewingDraft.suggestions.map((item: { id: string }) => [item.id, { state: "accepted" }]),
      );
      await authed(`/api/jobs/${reviewing.id}/draft`, {
        method: "PATCH",
        body: JSON.stringify({ revision: reviewingDraft.revision, decisions }),
      });
      const ready = (await (await authed(`/api/jobs/${reviewing.id}`)).json()).data;
      expect(ready.pendingSuggestionCount).toBe(0);
      expect(ready.progressStatus).toBe("ready_to_export");
    }

    const exported = await createJob("导出科技");
    await authed(`/api/jobs/${exported.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: exported.jdRevision }),
    });
    const exportDraft = (await (
      await authed(`/api/jobs/${exported.id}/tailor`, {
        method: "POST",
        body: JSON.stringify({
          resumeId: resume.id,
          resumeRevision: resume.revision,
          jdRevision: exported.jdRevision,
        }),
      })
    ).json()).data;
    await authed(`/api/jobs/${exported.id}/versions`, {
      method: "POST",
      body: JSON.stringify({ draftRevision: exportDraft.revision }),
    });
    const exportedDetail = (await (await authed(`/api/jobs/${exported.id}`)).json()).data;
    expect(exportedDetail.latestVersionNo).toBe(1);
    expect(exportedDetail.progressStatus).toBe("exported");

    const applied = await createJob("投递科技");
    await authed(`/api/jobs/${applied.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: applied.jdRevision }),
    });
    const applyDraft = (await (
      await authed(`/api/jobs/${applied.id}/tailor`, {
        method: "POST",
        body: JSON.stringify({
          resumeId: resume.id,
          resumeRevision: resume.revision,
          jdRevision: applied.jdRevision,
        }),
      })
    ).json()).data;
    const version = (await (
      await authed(`/api/jobs/${applied.id}/versions`, {
        method: "POST",
        body: JSON.stringify({ draftRevision: applyDraft.revision }),
      })
    ).json()).data;
    await authed(`/api/jobs/${applied.id}/application`, {
      method: "PUT",
      body: JSON.stringify({ versionId: version.id, appliedDate: "2026-12-31" }),
    });
    const appliedDetail = (await (await authed(`/api/jobs/${applied.id}`)).json()).data;
    expect(appliedDetail.progressStatus).toBe("applied");
    expect(appliedDetail.application.versionNo).toBe(1);
    expect(appliedDetail.appliedDate).toBe("2026-12-31");

    const columns = await env.DB.prepare("PRAGMA table_info(jobs)").all<{ name: string }>();
    expect(columns.results.map((column) => column.name)).not.toContain("status");
  });

  it("marks draftStale after the JD changes and keeps list order by updated_at desc", async () => {
    await enableProject();
    const resume = await createResume();
    const first = await createJob("排序甲");
    await authed(`/api/jobs/${first.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: first.jdRevision }),
    });
    await authed(`/api/jobs/${first.id}/tailor`, {
      method: "POST",
      body: JSON.stringify({
        resumeId: resume.id,
        resumeRevision: resume.revision,
        jdRevision: first.jdRevision,
      }),
    });
    const second = await createJob("排序乙");
    const listed = (await (await authed("/api/jobs")).json()).data as Array<{ company: string }>;
    expect(listed[0]?.company).toBe("排序乙");

    const detail = (await (await authed(`/api/jobs/${first.id}`)).json()).data;
    await authed(`/api/jobs/${first.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        jdText: "负责 Vue3 页面开发，了解 SSE，并补充工程化要求。",
        revision: detail.revision,
        confirmJdUpdate: true,
      }),
    });
    const staleDraft = (await (await authed(`/api/jobs/${first.id}`)).json()).data;
    expect(staleDraft.draftStale).toBe(true);
    expect(staleDraft.hasDraft).toBe(true);
    expect(second.id).toBeTruthy();
  });
});
