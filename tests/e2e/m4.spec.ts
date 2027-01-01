import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("owner@example.test");
  await page.getByTestId("login-submit").click();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
}

async function apiJson(page: Page, pathName: string, init: { method?: string; data?: unknown } = {}) {
  return page.evaluate(
    async ({ pathName, init }) => {
      const response = await fetch(pathName, {
        method: init.method ?? "GET",
        headers: init.data ? { "content-type": "application/json" } : undefined,
        body: init.data ? JSON.stringify(init.data) : undefined,
        credentials: "include",
      });
      return { status: response.status, body: await response.json() };
    },
    { pathName, init },
  );
}

async function ensureResume(page: Page) {
  const listed = await apiJson(page, "/api/resumes");
  const existing = (listed.body.data as Array<{ id: string; name: string; revision: number }>).find(
    (item) => item.name === "M4 母版",
  );
  if (existing) return existing;
  const created = await apiJson(page, "/api/resumes", {
    method: "POST",
    data: {
      name: "M4 母版",
      isDefault: true,
      body: {
        schemaVersion: 1,
        basics: { name: "林示例" },
        summary: "参与订单模块开发",
        skills: [{ id: "skill-vue", text: "Vue3" }],
        education: [],
        work: [],
        projects: [{ id: "proj-order", title: "订单列表", bullets: [{ id: "proj-order-b1", text: "参与订单模块开发" }] }],
        pageTarget: 2,
      },
    },
  });
  expect(created.status).toBe(200);
  return created.body.data as { id: string; revision: number };
}

async function prepareExportedJob(page: Page, company: string, title: string) {
  const resume = await ensureResume(page);
  const jobRes = await apiJson(page, "/api/jobs", {
    method: "POST",
    data: {
      company,
      title,
      jdText: "负责 Vue3 页面开发，了解 SSE。",
      source: "手动粘贴",
    },
  });
  expect(jobRes.status).toBe(200);
  const job = jobRes.body.data.job as { id: string; jdRevision: number };
  const analyzed = await apiJson(page, `/api/jobs/${job.id}/analyze`, {
    method: "POST",
    data: { jdRevision: job.jdRevision },
  });
  expect(analyzed.status).toBe(200);
  const tailored = await apiJson(page, `/api/jobs/${job.id}/tailor`, {
    method: "POST",
    data: { resumeId: resume.id, resumeRevision: resume.revision, jdRevision: job.jdRevision },
  });
  expect(tailored.status).toBe(200);
  const exported = await apiJson(page, `/api/jobs/${job.id}/versions`, {
    method: "POST",
    data: { draftRevision: tailored.body.data.revision },
  });
  expect(exported.status).toBe(200);
  await page.goto(`/jobs/${job.id}`);
  await expect(page.getByTestId("job-detail")).toBeVisible();
  await expect(page.getByTestId("record-application")).toBeVisible();
  return job;
}

test("exporting a job snapshot does not create an application or Notion sync", async ({ page }) => {
  await login(page);
  const job = await prepareExportedJob(page, "M4 导出科技", "Vue 前端");
  await expect(page.getByTestId("notion-sync-panel")).toHaveCount(0);
  const detail = await apiJson(page, `/api/jobs/${job.id}`);
  expect(detail.body.data.application).toBeNull();
});

test("confirming an application syncs Notion and a second job at the same company needs a choice", async ({ page }) => {
  await login(page);
  await prepareExportedJob(page, "M4 同步科技", "Vue 前端");
  await page.getByTestId("record-application").click();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("applied-date")).toBeVisible();
  await expect(page.getByTestId("notion-sync-state")).toContainText("已同步");
  await expect(page.getByTestId("notion-open-link")).toBeVisible();

  await prepareExportedJob(page, "M4 同步科技", "全栈偏前端");
  await page.getByTestId("record-application").click();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("notion-sync-state")).toContainText("需核对");
  await expect(page.getByTestId("notion-candidates")).toBeVisible();
  await page.getByTestId("notion-link-candidate").click();
  await expect(page.getByTestId("notion-sync-state")).toContainText("已同步");
});

test("user can confirm creating a new Notion page after candidate check", async ({ page }) => {
  await login(page);
  await prepareExportedJob(page, "M4 新建科技", "Vue 前端");
  await page.getByTestId("record-application").click();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("notion-sync-state")).toContainText("已同步");

  await prepareExportedJob(page, "M4 新建科技", "前端开发");
  await page.getByTestId("record-application").click();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("notion-candidates")).toBeVisible();
  await page.getByTestId("notion-create-new").click();
  await expect(page.getByTestId("notion-sync-state")).toContainText("已同步");
});

test("failed Notion sync keeps the local application and can be retried", async ({ page }) => {
  await login(page);
  await prepareExportedJob(page, "同步失败科技", "Vue 前端");
  await page.getByTestId("record-application").click();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("applied-date")).toBeVisible();
  await expect(page.getByTestId("notion-sync-state")).toContainText("同步失败");
  await page.getByTestId("notion-retry-sync").click();
  await expect(page.getByTestId("notion-sync-state")).toContainText("已同步");
});

test("timeout Notion sync stays needs_check until the user confirms create", async ({ page }) => {
  await login(page);
  await prepareExportedJob(page, "同步超时科技", "Vue 前端");
  await page.getByTestId("record-application").click();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("applied-date")).toBeVisible();
  await expect(page.getByTestId("notion-sync-state")).toContainText("需核对");
  await expect(page.getByTestId("notion-recheck")).toBeVisible();
  await page.getByTestId("notion-recheck").click();
  await expect(page.getByTestId("notion-sync-state")).toContainText("需核对");
  await page.getByTestId("notion-create-new").click();
  await expect(page.getByTestId("notion-sync-state")).toContainText("已同步");
});

test("unconfigured Notion still keeps the local application and shows a clear hint", async ({ page }) => {
  await login(page);
  await page.route("**/api/applications/*/sync", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.syncState = "unconfigured";
    body.data.syncMessage = "尚未配置 Notion，投递已记录在工作台。";
    body.data.notionUrl = null;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  await page.route("**/api/jobs/*/application", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (body.data) {
      body.data.syncState = "unconfigured";
      body.data.syncMessage = "尚未配置 Notion，投递已记录在工作台。";
      body.data.notionUrl = null;
    }
    await route.fulfill({
      status: response.status(),
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  await prepareExportedJob(page, "M4 未配置科技", "Vue 前端");
  await page.getByTestId("record-application").click();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("applied-date")).toBeVisible();
  await expect(page.getByTestId("notion-sync-state")).toContainText("未配置");
  await expect(page.getByTestId("notion-sync-message")).toContainText("尚未配置 Notion");
});

test("built extension manifest stays minimal and popup uses the workbench brand", async () => {
  const manifestPath = path.resolve("apps/extension/.output/chrome-mv3/manifest.json");
  expect(existsSync(manifestPath)).toBe(true);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    name: string;
    permissions: string[];
    host_permissions: string[];
  };
  expect(manifest.name).toBe("Boring AI Resume");
  expect(manifest.permissions.sort()).toEqual(["activeTab", "scripting", "storage"]);
  expect(manifest.host_permissions).toEqual(["http://127.0.0.1/*", "http://localhost/*"]);
  const popup = readFileSync(path.resolve("apps/extension/.output/chrome-mv3/popup.html"), "utf8");
  expect(popup).toContain("Boring AI Resume");
});
