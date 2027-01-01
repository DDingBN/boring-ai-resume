/**
 * T019 / A07 / A09 独立测试。
 * 只通过公开 HTTP 契约、隔离 D1 和 Notion 替身观察行为，不依赖同步实现细节。
 */
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applicationSchema, resumeSchema, type ApplicationRecord } from "@boring-ai-resume/shared";
import {
  getMockNotionPage,
  getMockNotionStats,
  listMockNotionPages,
  resetMockNotion,
  seedMockNotionPage,
  setMockNotionFailure,
} from "../src/notion/mock-store";
import { createTestKeys, signAccessJwt } from "./jwt";

const COMPANY = "示例科技";
const SIMILAR_COMPANY = "示例科技有限公司";
const TITLE = "Vue 前端";
const JD_TEXT = "负责 Vue3 页面开发，了解 SSE。";
const JD_URL = "https://jobs.example.test/vue-frontend";
const APPLIED_DATE = "2026-12-31";
const PHONE = "13800000000";
const EMAIL = "lin@example.test";
const FAKE_NOTION_TOKEN = "ntn_test_fictional_token_do_not_leak";
const HANDWRITTEN_NOTES = "手写复盘：一面问了虚拟列表，不要覆盖。";
const LATER_STATUS = "面试中";

const resumeBody = resumeSchema.parse({
  schemaVersion: 1,
  basics: { name: "林示例", phone: PHONE, email: EMAIL, city: "杭州" },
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

type TestEnv = {
  ACCESS_JWKS_JSON?: string;
  NOTION_MODE?: string;
  NOTION_TOKEN?: string;
  NOTION_DATA_SOURCE_ID?: string;
};

type JobRecord = { id: string; jdRevision: number; sourceUrl: string | null };
type DraftRecord = { revision: number };
type VersionRecord = { id: string; versionNo: number };

let privateKey: CryptoKey;
let jwks: { keys: unknown[] };

function testEnv() {
  return env as TestEnv;
}

async function authed(path: string, init: RequestInit = {}) {
  testEnv().ACCESS_JWKS_JSON = JSON.stringify(jwks);
  const token = await signAccessJwt(privateKey);
  const headers = new Headers(init.headers);
  headers.set("Cf-Access-Jwt-Assertion", token);
  headers.set("Origin", "https://resume.example.test");
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return exports.default.fetch(`https://resume.example.test${path}`, { ...init, headers });
}

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return { text, body: JSON.parse(text) as Record<string, unknown> };
  } catch {
    return { text, body: null };
  }
}

function parseApplication(payload: unknown): ApplicationRecord {
  return applicationSchema.parse(payload);
}

function enableMockNotion() {
  testEnv().NOTION_MODE = "mock";
  testEnv().NOTION_TOKEN = FAKE_NOTION_TOKEN;
  testEnv().NOTION_DATA_SOURCE_ID = "ds_fictional_offer_board";
}

function disableNotion() {
  testEnv().NOTION_MODE = "unconfigured";
  testEnv().NOTION_TOKEN = undefined;
  testEnv().NOTION_DATA_SOURCE_ID = undefined;
}

async function resetTables() {
  await env.DB.prepare("DELETE FROM applications").run();
  await env.DB.prepare("DELETE FROM resume_versions").run();
  await env.DB.prepare("DELETE FROM drafts").run();
  await env.DB.prepare("DELETE FROM jobs").run();
  await env.DB.prepare("DELETE FROM resumes").run();
  await env.DB.prepare("DELETE FROM projects").run();
}

async function setupExportedJob(options: { sourceUrl?: string | null } = {}) {
  const resumeRes = await authed("/api/resumes", {
    method: "POST",
    body: JSON.stringify({ name: "虚构母版", body: resumeBody, isDefault: true }),
  });
  expect(resumeRes.status).toBe(200);
  const resume = (await resumeRes.json()).data as { id: string; revision: number };

  const jobPayload: Record<string, unknown> = {
    company: COMPANY,
    title: TITLE,
    jdText: JD_TEXT,
    source: options.sourceUrl ? "manual" : "manual",
    salary: "20-30K",
    city: "杭州",
  };
  if (options.sourceUrl) {
    jobPayload.sourceUrl = options.sourceUrl;
  }
  const jobRes = await authed("/api/jobs", {
    method: "POST",
    body: JSON.stringify(jobPayload),
  });
  expect(jobRes.status).toBe(200);
  const job = (await jobRes.json()).data.job as JobRecord;

  const analyzed = await authed(`/api/jobs/${job.id}/analyze`, {
    method: "POST",
    body: JSON.stringify({ jdRevision: job.jdRevision }),
  });
  expect(analyzed.status).toBe(200);

  const tailored = await authed(`/api/jobs/${job.id}/tailor`, {
    method: "POST",
    body: JSON.stringify({
      resumeId: resume.id,
      resumeRevision: resume.revision,
      jdRevision: job.jdRevision,
    }),
  });
  expect(tailored.status).toBe(200);
  const draft = (await tailored.json()).data as DraftRecord;

  const versionRes = await authed(`/api/jobs/${job.id}/versions`, {
    method: "POST",
    body: JSON.stringify({ draftRevision: draft.revision }),
  });
  expect(versionRes.status).toBe(200);
  const version = (await versionRes.json()).data as VersionRecord;
  return { job, resume, draft, version };
}

async function confirmApplication(jobId: string, versionId: string) {
  const applied = await authed(`/api/jobs/${jobId}/application`, {
    method: "PUT",
    body: JSON.stringify({ versionId, appliedDate: APPLIED_DATE }),
  });
  expect(applied.status).toBe(200);
  const { body } = await readJson(applied);
  return parseApplication(body?.data);
}

async function syncApplication(
  applicationId: string,
  payload: Record<string, unknown> = {},
) {
  const response = await authed(`/api/applications/${applicationId}/sync`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const parsed = await readJson(response);
  return { response, ...parsed };
}

async function getApplication(applicationId: string) {
  const response = await authed(`/api/applications/${applicationId}`);
  expect(response.status).toBe(200);
  const { body } = await readJson(response);
  return parseApplication(body?.data);
}

async function getApplicationByJob(jobId: string) {
  const response = await authed(`/api/jobs/${jobId}/application`);
  expect(response.status).toBe(200);
  const { body } = await readJson(response);
  return parseApplication(body?.data);
}

async function countApplications() {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM applications").first<{ n: number }>();
  return row?.n ?? 0;
}

async function readStoredApplication(applicationId: string) {
  return env.DB.prepare("SELECT * FROM applications WHERE id = ?").bind(applicationId).first<Record<string, unknown>>();
}

function seedExistingCompanyPage(company = COMPANY) {
  return seedMockNotionPage({
    company,
    title: TITLE,
    status: LATER_STATUS,
    jdUrl: JD_URL,
    notes: HANDWRITTEN_NOTES,
    appliedDate: "2026-11-01",
    salary: "面议",
    channel: "内推",
    managedSummary: "旧摘要，可被本工具更新",
  });
}

function assertNoSecretLeak(text: string) {
  expect(text).not.toContain(FAKE_NOTION_TOKEN);
  expect(text).not.toContain(PHONE);
  expect(text).not.toContain(EMAIL);
  expect(text).not.toContain("NOTION_TOKEN");
}

describe("T019 independent Notion sync A07 A09", () => {
  beforeEach(async () => {
    const keys = await createTestKeys();
    privateKey = keys.privateKey;
    jwks = keys.jwks;
    testEnv().ACCESS_JWKS_JSON = JSON.stringify(jwks);
    disableNotion();
    resetMockNotion();
    await resetTables();
  });

  afterEach(() => {
    disableNotion();
    resetMockNotion();
  });

  it("A09: confirming an application without Notion config stays unconfigured and keeps the D1 row", async () => {
    disableNotion();
    const { job, version } = await setupExportedJob();
    const application = await confirmApplication(job.id, version.id);
    expect(application.appliedDate).toBe(APPLIED_DATE);
    expect(application.versionId).toBe(version.id);

    const synced = await syncApplication(application.id, { revision: application.revision });
    expect(synced.response.status).toBeLessThan(500);
    expect(synced.body).not.toBeNull();
    const afterSync = parseApplication(synced.body?.data);
    expect(afterSync.syncState).toBe("unconfigured");
    expect(afterSync.id).toBe(application.id);

    const reread = await getApplication(application.id);
    expect(reread.syncState).toBe("unconfigured");
    expect(reread.jobId).toBe(job.id);
    expect(await countApplications()).toBe(1);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(listMockNotionPages()).toHaveLength(0);
  });

  it("A07: exporting a snapshot does not create an application or call Notion", async () => {
    enableMockNotion();
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    expect(version.versionNo).toBe(1);

    const missing = await authed(`/api/jobs/${job.id}/application`);
    expect(missing.status).toBe(404);
    expect(await countApplications()).toBe(0);

    const stats = getMockNotionStats();
    expect(stats.queryCount).toBe(0);
    expect(stats.createCount).toBe(0);
    expect(stats.updateCount).toBe(0);
    expect(stats.pageCount).toBe(0);

    const reprint = await authed(`/api/versions/${version.id}`);
    expect(reprint.status).toBe(200);
    expect(await countApplications()).toBe(0);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(getMockNotionStats().queryCount).toBe(0);
  });

  it("A09: mock mode with no company candidate may create exactly one page and become synced", async () => {
    enableMockNotion();
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    const application = await confirmApplication(job.id, version.id);

    const synced = await syncApplication(application.id, { revision: application.revision });
    expect(synced.response.status).toBe(200);
    const afterSync = parseApplication(synced.body?.data);
    expect(afterSync.syncState).toBe("synced");
    expect(afterSync.notionPageId).toBeTruthy();
    expect(afterSync.notionUrl).toBeTruthy();

    const stats = getMockNotionStats();
    expect(stats.queryCount).toBeGreaterThanOrEqual(1);
    expect(stats.createCount).toBe(1);
    expect(stats.pageCount).toBe(1);

    const page = getMockNotionPage(afterSync.notionPageId!);
    expect(page?.company).toBe(COMPANY);
    expect(page?.appliedDate).toBe(APPLIED_DATE);
    expect(page?.status).toBe("已投");

    const reread = await getApplicationByJob(job.id);
    expect(reread.syncState).toBe("synced");
    expect(reread.notionPageId).toBe(afterSync.notionPageId);

    const again = await syncApplication(application.id, { revision: reread.revision });
    expect(again.response.status).toBe(200);
    expect(parseApplication(again.body?.data).syncState).toBe("synced");
    expect(getMockNotionStats().createCount).toBe(1);
    expect(listMockNotionPages()).toHaveLength(1);
  });

  it("A09: an existing same-company page returns needs_check and does not create or overwrite", async () => {
    enableMockNotion();
    const existing = seedExistingCompanyPage(COMPANY);
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    const application = await confirmApplication(job.id, version.id);

    const synced = await syncApplication(application.id, { revision: application.revision });
    expect(synced.response.status).toBe(200);
    const afterSync = parseApplication(synced.body?.data);
    expect(afterSync.syncState).toBe("needs_check");
    expect(afterSync.candidates?.length).toBeGreaterThanOrEqual(1);
    expect(afterSync.candidates?.some((item) => item.pageId === existing.pageId)).toBe(true);
    expect(afterSync.candidates?.some((item) => item.match === "exact" || item.match === "similar")).toBe(true);

    expect(getMockNotionStats().createCount).toBe(0);
    expect(listMockNotionPages()).toHaveLength(1);
    const unchanged = getMockNotionPage(existing.pageId);
    expect(unchanged?.notes).toBe(HANDWRITTEN_NOTES);
    expect(unchanged?.status).toBe(LATER_STATUS);
    expect(unchanged?.appliedDate).toBe("2026-11-01");

    const reread = await getApplication(application.id);
    expect(reread.syncState).toBe("needs_check");
    expect(reread.notionPageId).toBeNull();
  });

  it("A09: a similar company name also requires confirmation and lists candidates", async () => {
    enableMockNotion();
    const existing = seedExistingCompanyPage(SIMILAR_COMPANY);
    const { job, version } = await setupExportedJob();
    const application = await confirmApplication(job.id, version.id);

    const synced = await syncApplication(application.id, { revision: application.revision });
    expect(synced.response.status).toBe(200);
    const afterSync = parseApplication(synced.body?.data);
    expect(afterSync.syncState).toBe("needs_check");
    expect(afterSync.candidates?.some((item) => item.pageId === existing.pageId)).toBe(true);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(getMockNotionPage(existing.pageId)?.notes).toBe(HANDWRITTEN_NOTES);
    expect(getMockNotionPage(existing.pageId)?.status).toBe(LATER_STATUS);
  });

  it("A09: linking a confirmed candidate updates mapped fields and keeps notes plus later status", async () => {
    enableMockNotion();
    const existing = seedExistingCompanyPage(COMPANY);
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    const application = await confirmApplication(job.id, version.id);

    const first = await syncApplication(application.id, { revision: application.revision });
    const pending = parseApplication(first.body?.data);
    expect(pending.syncState).toBe("needs_check");

    const linked = await syncApplication(application.id, {
      revision: pending.revision,
      resolution: { action: "link", pageId: existing.pageId },
    });
    expect(linked.response.status).toBe(200);
    const afterLink = parseApplication(linked.body?.data);
    expect(afterLink.syncState).toBe("synced");
    expect(afterLink.notionPageId).toBe(existing.pageId);

    const page = getMockNotionPage(existing.pageId);
    expect(page?.notes).toBe(HANDWRITTEN_NOTES);
    expect(page?.status).toBe(LATER_STATUS);
    expect(page?.appliedDate).toBe(APPLIED_DATE);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(listMockNotionPages()).toHaveLength(1);
    expect((await getApplication(application.id)).syncState).toBe("synced");
  });

  it("A09: explicit create resolution makes a new page only after confirmation", async () => {
    enableMockNotion();
    const existing = seedExistingCompanyPage(COMPANY);
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    const application = await confirmApplication(job.id, version.id);

    const premature = await syncApplication(application.id, {
      revision: application.revision,
      resolution: { action: "create" },
    });
    expect(premature.response.status).toBeGreaterThanOrEqual(400);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(listMockNotionPages()).toHaveLength(1);

    const first = await syncApplication(application.id, { revision: application.revision });
    const pending = parseApplication(first.body?.data);
    expect(pending.syncState).toBe("needs_check");
    expect(listMockNotionPages()).toHaveLength(1);

    const created = await syncApplication(application.id, {
      revision: pending.revision,
      resolution: { action: "create" },
    });
    expect(created.response.status).toBe(200);
    const afterCreate = parseApplication(created.body?.data);
    expect(afterCreate.syncState).toBe("synced");
    expect(afterCreate.notionPageId).toBeTruthy();
    expect(afterCreate.notionPageId).not.toBe(existing.pageId);
    expect(getMockNotionStats().createCount).toBe(1);
    expect(listMockNotionPages()).toHaveLength(2);
    expect(getMockNotionPage(existing.pageId)?.notes).toBe(HANDWRITTEN_NOTES);
    expect(getMockNotionPage(existing.pageId)?.status).toBe(LATER_STATUS);
    expect(getMockNotionPage(afterCreate.notionPageId!)?.company).toBe(COMPANY);
  });

  it("A09: a definite sync failure keeps the local application and retry does not duplicate pages", async () => {
    enableMockNotion();
    const { job, version } = await setupExportedJob();
    const application = await confirmApplication(job.id, version.id);

    setMockNotionFailure("failed");
    const failed = await syncApplication(application.id, { revision: application.revision });
    expect(failed.response.status).toBeLessThan(600);
    const failedState = failed.body?.data
      ? parseApplication(failed.body.data)
      : await getApplication(application.id);
    expect(failedState.syncState).toBe("failed");
    expect(await countApplications()).toBe(1);
    expect((await getApplication(application.id)).id).toBe(application.id);
    expect(getMockNotionStats().createCount).toBe(0);

    setMockNotionFailure(null);
    const retried = await syncApplication(application.id);
    expect(retried.response.status).toBe(200);
    const afterRetry = parseApplication(retried.body?.data);
    expect(afterRetry.syncState).toBe("synced");
    expect(getMockNotionStats().createCount).toBe(1);
    expect(listMockNotionPages()).toHaveLength(1);

    const retryAgain = await syncApplication(application.id);
    expect(parseApplication(retryAgain.body?.data).syncState).toBe("synced");
    expect(getMockNotionStats().createCount).toBe(1);
    expect(listMockNotionPages()).toHaveLength(1);
  });

  it("A09: timeout or unknown result becomes needs_check and must not blindly create another page", async () => {
    enableMockNotion();
    const { job, version } = await setupExportedJob();
    const application = await confirmApplication(job.id, version.id);

    setMockNotionFailure("timeout");
    const timedOut = await syncApplication(application.id, { revision: application.revision });
    expect(timedOut.response.status).toBeLessThan(600);
    const unknown = timedOut.body?.data
      ? parseApplication(timedOut.body.data)
      : await getApplication(application.id);
    expect(unknown.syncState).toBe("needs_check");
    expect(await countApplications()).toBe(1);

    const pagesAfterTimeout = listMockNotionPages().length;
    const createsAfterTimeout = getMockNotionStats().createCount;

    setMockNotionFailure(null);
    const blindRetry = await syncApplication(application.id);
    expect(blindRetry.response.status).toBeLessThan(500);
    const afterBlind = blindRetry.body?.data
      ? parseApplication(blindRetry.body.data)
      : await getApplication(application.id);
    expect(afterBlind.syncState).toBe("needs_check");
    expect(getMockNotionStats().createCount).toBe(createsAfterTimeout);
    expect(listMockNotionPages()).toHaveLength(pagesAfterTimeout);
  });

  it("A09: concurrent retries do not create two Notion pages", async () => {
    enableMockNotion();
    const { job, version } = await setupExportedJob();
    const application = await confirmApplication(job.id, version.id);

    const [first, second] = await Promise.all([
      syncApplication(application.id, { revision: application.revision }),
      syncApplication(application.id, { revision: application.revision }),
    ]);
    expect(first.response.status).toBeLessThan(500);
    expect(second.response.status).toBeLessThan(500);

    expect(getMockNotionStats().createCount).toBe(1);
    expect(listMockNotionPages()).toHaveLength(1);

    const reread = await getApplication(application.id);
    expect(["synced", "needs_check", "failed"]).toContain(reread.syncState);
    if (reread.syncState === "synced") {
      expect(reread.notionPageId).toBeTruthy();
    }
  });

  it("A09: responses and stored fields do not leak the Notion token or resume contacts", async () => {
    enableMockNotion();
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    const application = await confirmApplication(job.id, version.id);
    const synced = await syncApplication(application.id, { revision: application.revision });
    const reread = await getApplication(application.id);
    const stored = await readStoredApplication(application.id);
    const pages = listMockNotionPages();

    assertNoSecretLeak(synced.text);
    assertNoSecretLeak(JSON.stringify(reread));
    assertNoSecretLeak(JSON.stringify(stored));
    assertNoSecretLeak(JSON.stringify(pages));
    for (const page of pages) {
      expect(page.managedSummary ?? "").not.toContain(PHONE);
      expect(page.managedSummary ?? "").not.toContain(EMAIL);
      expect(page.notes).not.toContain(PHONE);
      expect(page.notes).not.toContain(EMAIL);
    }
  });

  it("A09: a matching JD URL alone must not skip company-name confirmation", async () => {
    enableMockNotion();
    const otherCompany = seedMockNotionPage({
      company: "另一家示例公司",
      title: TITLE,
      status: LATER_STATUS,
      jdUrl: JD_URL,
      notes: HANDWRITTEN_NOTES,
      appliedDate: "2026-10-01",
    });
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    const application = await confirmApplication(job.id, version.id);

    const synced = await syncApplication(application.id, { revision: application.revision });
    expect(synced.response.status).toBe(200);
    const afterSync = parseApplication(synced.body?.data);

    expect(getMockNotionStats().queryCount).toBeGreaterThanOrEqual(1);
    expect(getMockNotionPage(otherCompany.pageId)?.notes).toBe(HANDWRITTEN_NOTES);
    expect(getMockNotionPage(otherCompany.pageId)?.status).toBe(LATER_STATUS);
    expect(afterSync.notionPageId).not.toBe(otherCompany.pageId);

    if (afterSync.syncState === "synced") {
      expect(afterSync.notionPageId).toBeTruthy();
      expect(getMockNotionPage(afterSync.notionPageId!)?.company).toBe(COMPANY);
    } else {
      expect(afterSync.syncState).toBe("needs_check");
    }
  });

  it("A09: a company-name hit still requires confirmation even when the JD URL also matches", async () => {
    enableMockNotion();
    const existing = seedExistingCompanyPage(COMPANY);
    const { job, version } = await setupExportedJob({ sourceUrl: JD_URL });
    const application = await confirmApplication(job.id, version.id);

    const synced = await syncApplication(application.id, { revision: application.revision });
    const afterSync = parseApplication(synced.body?.data);
    expect(afterSync.syncState).toBe("needs_check");
    expect(afterSync.notionPageId).not.toBe(existing.pageId);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(getMockNotionStats().updateCount).toBe(0);
    expect(getMockNotionPage(existing.pageId)?.notes).toBe(HANDWRITTEN_NOTES);
    expect(getMockNotionPage(existing.pageId)?.status).toBe(LATER_STATUS);
  });

  it("A09: jobs without a JD URL still search by company name before any create", async () => {
    enableMockNotion();
    const existing = seedExistingCompanyPage(COMPANY);
    const { job, version } = await setupExportedJob({ sourceUrl: null });
    expect(job.sourceUrl).toBeNull();
    const application = await confirmApplication(job.id, version.id);

    const synced = await syncApplication(application.id, { revision: application.revision });
    const afterSync = parseApplication(synced.body?.data);
    expect(getMockNotionStats().queryCount).toBeGreaterThanOrEqual(1);
    expect(afterSync.syncState).toBe("needs_check");
    expect(getMockNotionStats().createCount).toBe(0);
    expect(getMockNotionPage(existing.pageId)?.notes).toBe(HANDWRITTEN_NOTES);
  });

  it("A09: GET application routes never start a Notion sync", async () => {
    enableMockNotion();
    const { job, version } = await setupExportedJob();
    const application = await confirmApplication(job.id, version.id);

    await authed(`/api/applications/${application.id}`);
    await authed(`/api/jobs/${job.id}/application`);
    expect(getMockNotionStats().queryCount).toBe(0);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(getMockNotionStats().updateCount).toBe(0);
    expect((await getApplication(application.id)).id).toBe(application.id);
  });

  it("A09: linking a page outside the candidate board is rejected", async () => {
    enableMockNotion();
    const existing = seedExistingCompanyPage(COMPANY);
    const { job, version } = await setupExportedJob();
    const application = await confirmApplication(job.id, version.id);
    const first = await syncApplication(application.id, { revision: application.revision });
    const pending = parseApplication(first.body?.data);
    expect(pending.syncState).toBe("needs_check");

    const rejected = await syncApplication(application.id, {
      revision: pending.revision,
      resolution: { action: "link", pageId: "page_not_on_offer_board" },
    });
    expect(rejected.response.status).toBeGreaterThanOrEqual(400);
    expect(getMockNotionStats().createCount).toBe(0);
    expect(getMockNotionPage(existing.pageId)?.notes).toBe(HANDWRITTEN_NOTES);
    expect((await getApplication(application.id)).syncState).toBe("needs_check");
  });
});
