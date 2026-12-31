import { expect, test } from "@playwright/test";

async function login(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("owner@example.test");
  await page.getByTestId("login-submit").click();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
}

test("analyze, tailor, export V1/V2, apply V1 and reprint after deleting master", async ({ page }) => {
  await login(page);

  await page.getByRole("link", { name: "个人资料" }).click();
  await page.getByTestId("open-upload-project").click();
  await page.getByTestId("project-name").fill("M3 订单列表");
  await page.getByTestId("project-file").setInputFiles({
    name: "order.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# 订单列表\n本人定位长列表瓶颈并接入团队封装的虚拟滚动组件，未参与 SSE，无性能数字。"),
  });
  await page.getByTestId("save-project").click();
  const projectCard = page.locator("article").filter({ hasText: "M3 订单列表" });
  await expect(projectCard.getByText("已停用")).toBeVisible();
  await projectCard.getByRole("button", { name: "启用" }).click();
  await expect(projectCard.getByText("已启用")).toBeVisible();

  await page.getByRole("link", { name: "我的简历" }).click();
  await page.getByTestId("open-import").click();
  await page.getByTestId("resume-paste").fill("林示例\n参与订单模块开发\n负责订单列表页面");
  await page.getByTestId("parse-resume").click();
  await expect(page.getByTestId("resume-summary")).toBeVisible();
  await page.getByTestId("resume-name").fill("M3 母版");
  await page.getByTestId("save-resume").click();
  await expect(page.getByText("母版已保存")).toBeVisible();

  await page.getByRole("link", { name: "岗位库" }).click();
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("M3 示例科技");
  await page.getByTestId("job-title").fill("Vue 前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
  await page.getByTestId("save-job").click();
  await expect(page.getByTestId("analyze-jd")).toBeVisible();
  await expect(page.getByText("来源：手动粘贴")).toBeVisible();
  await expect(page.getByTestId("tailor-need-analysis")).toHaveText("请先分析 JD 后再开始定制");
  await page.getByTestId("analyze-jd").click();
  await expect(page.getByTestId("jd-analysis")).toBeVisible();
  await expect(page.getByTestId("start-tailor")).toBeVisible();
  await page.getByTestId("resume-select").selectOption({ label: "M3 母版" });
  const tailorBox = await page.getByTestId("start-tailor").boundingBox();
  expect(tailorBox?.width ?? 0).toBeLessThan(240);
  await page.getByTestId("start-tailor").click();
  await expect(page.getByTestId("review-panel")).toBeVisible();
  const diffText = await page.getByTestId("suggestion-diff").innerText();
  expect(diffText.split("参与订单模块开发").length - 1).toBe(1);
  expect(diffText.split("定位长列表瓶颈并接入已有虚拟滚动组件").length - 1).toBe(1);

  await page.getByTestId("export-job").click();
  await expect(page.getByTestId("version-list")).toContainText("V1");

  await page.locator("[data-testid^='accept-']").first().click();
  await page.getByTestId("export-job").click();
  await expect(page.getByTestId("version-list")).toContainText("V2");

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByTestId("record-application").click();
  const confirmBox = await page.getByTestId("confirm-application").boundingBox();
  expect(confirmBox).toBeTruthy();
  expect((confirmBox?.y ?? 0) + (confirmBox?.height ?? 0)).toBeLessThanOrEqual(800);
  const versionSelect = page.getByTestId("apply-version");
  const labels = await versionSelect.locator("option").allTextContents();
  const v1Index = labels.findIndex((label) => label.includes("V1"));
  await versionSelect.selectOption({ index: v1Index });
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("applied-date")).toBeVisible();

  await page.getByRole("link", { name: "我的简历" }).click();
  const resumeCard = page.locator("article").filter({ hasText: "M3 母版" });
  await resumeCard.getByRole("button", { name: "更多" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("menuitem", { name: "删除" }).click();

  await page.getByRole("link", { name: "岗位库" }).click();
  await page.getByText("M3 示例科技").first().click();
  await page.getByTestId("reprint-v1").click();
  await expect(page.getByTestId("a4-preview")).toContainText("参与订单模块开发");
});

test("job detail stays usable at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("窄屏科技");
  await page.getByTestId("job-title").fill("前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发。");
  await page.getByTestId("save-job").click();
  await expect(page.getByTestId("analyze-jd")).toBeVisible();
  const box = await page.getByTestId("analyze-jd").boundingBox();
  expect(box).toBeTruthy();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375);
});

test("375px job detail shows title and status on the first screen while onboarding is still visible", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("首屏科技");
  await page.getByTestId("job-title").fill("前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发。");
  await page.getByTestId("save-job").click();
  await page.getByRole("link", { name: "岗位库" }).click();
  await expect(page.getByTestId("job-list")).toBeVisible();
  await page.getByTestId("job-list").getByText("首屏科技").click();
  await expect(page.getByTestId("back-to-list")).toBeVisible();
  await expect(page.getByTestId("onboarding-card")).toBeHidden();
  await expect(page.getByTestId("job-status-filters")).toBeHidden();
  const title = page.getByRole("heading", { name: "首屏科技 · 前端" });
  const status = page.getByTestId("job-status");
  await expect(title).toBeVisible();
  await expect(status).toBeVisible();
  const titleBox = await title.boundingBox();
  const statusBox = await status.boundingBox();
  expect(titleBox).toBeTruthy();
  expect(statusBox).toBeTruthy();
  expect((titleBox?.y ?? 9999) + (titleBox?.height ?? 0)).toBeLessThanOrEqual(812);
  expect((statusBox?.y ?? 9999) + (statusBox?.height ?? 0)).toBeLessThanOrEqual(812);
  await expect(page.getByTestId("job-flow")).toBeVisible();
});

test("375px analyzed job detail keeps the fifth step visible and does not overflow horizontally", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("窄屏分析科技");
  await page.getByTestId("job-title").fill("前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
  await page.getByTestId("job-url").fill("https://example.com/jobs/very-long-source-link-for-mobile-overflow-check");
  await page.getByTestId("save-job").click();
  await page.getByTestId("analyze-jd").click();
  await expect(page.getByTestId("jd-analysis")).toBeVisible();
  await expect(page.getByTestId("open-jd-edit")).toBeVisible();
  const appliedStep = page.getByTestId("job-flow").getByText("已投递");
  await expect(appliedStep).toBeVisible();
  const stepBox = await appliedStep.boundingBox();
  expect(stepBox).toBeTruthy();
  expect(stepBox?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((stepBox?.x ?? 9999) + (stepBox?.width ?? 0)).toBeLessThanOrEqual(375);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByTestId("open-jd-edit").click();
  await page.getByTestId("job-detail-jd").fill("负责 Vue3 页面开发，了解 SSE，并支持移动端。");
  await page.getByTestId("confirm-jd-update").click();
  await expect(page.getByTestId("analysis-stale")).toBeVisible();
  const staleOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(staleOverflow).toBeLessThanOrEqual(0);
});

test("desktop master-detail, status filters and no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  errors.length = 0;
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("筛选科技");
  await page.getByTestId("job-title").fill("前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发。");
  await page.getByTestId("save-job").click();
  await expect(page.getByTestId("jobs-master-detail")).toBeVisible();
  await expect(page.getByTestId("job-list")).toBeVisible();
  await expect(page.getByTestId("job-detail")).toBeVisible();
  await expect(page.getByTestId("filter-all")).toBeVisible();
  await expect(page.getByTestId("filter-pending_analysis")).toBeVisible();
  await page.getByTestId("filter-pending_analysis").click();
  await expect(page.getByTestId("job-list")).toContainText("筛选科技");
  expect(errors.filter((item) => !item.includes("favicon"))).toEqual([]);
});

test("375px can read status, versions and record an application", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.getByRole("link", { name: "我的简历" }).click();
  await page.getByTestId("open-import").click();
  await page.getByTestId("resume-paste").fill("林示例\n参与订单模块开发");
  await page.getByTestId("parse-resume").click();
  await page.getByTestId("save-resume").click();
  await expect(page.getByText("母版已保存")).toBeVisible();

  await page.getByRole("link", { name: "岗位库" }).click();
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("手机科技");
  await page.getByTestId("job-title").fill("前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
  await page.getByTestId("save-job").click();
  await expect(page.getByTestId("job-status")).toBeVisible();
  await page.getByTestId("analyze-jd").click();
  await page.getByTestId("start-tailor").click();
  await expect(page.getByTestId("review-panel")).toBeVisible();
  await page.getByTestId("export-job").click();
  await expect(page.getByTestId("version-list")).toContainText("V1");
  await page.getByTestId("record-application").click();
  await expect(page.getByTestId("confirm-application")).toBeVisible();
  await page.getByTestId("confirm-application").click();
  await expect(page.getByTestId("applied-date")).toBeVisible();
  await expect(page.getByTestId("job-status")).toContainText("已投递");
});

test("opening a new job detail does not request missing draft or application", async ({ page }) => {
  const missing: string[] = [];
  page.on("response", (response) => {
    if (response.status() === 404 && /\/api\/jobs\/[^/]+\/(draft|application)$/.test(response.url())) {
      missing.push(response.url());
    }
  });
  await login(page);
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("空状态科技");
  await page.getByTestId("job-title").fill("前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发。");
  await page.getByTestId("save-job").click();
  await expect(page.getByTestId("analyze-jd")).toBeVisible();
  await expect(page.getByTestId("tailor-need-analysis")).toBeVisible();
  expect(missing).toEqual([]);
});
