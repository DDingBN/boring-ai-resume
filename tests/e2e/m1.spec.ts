import { expect, test } from "@playwright/test";

test("unauthenticated API returns JSON and pages stay private", async ({ request, page }) => {
  const api = await request.get("/api/jobs");
  expect(api.status()).toBe(401);
  expect(api.headers()["content-type"] ?? "").toContain("application/json");
  const body = await api.json();
  expect(body.error.code).toBeTruthy();
  expect(JSON.stringify(body)).not.toContain("示例科技");

  await page.goto("/jobs");
  await expect(page.getByRole("heading", { name: "登录工作台" })).toBeVisible();
  await expect(page.getByText("示例科技")).toHaveCount(0);
});

test("owner can open three pages and save the same job twice", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("owner@example.test");
  await page.getByTestId("login-submit").click();

  await page.getByRole("link", { name: "个人资料" }).click();
  await expect(page.getByRole("heading", { name: "个人资料" })).toBeVisible();

  await page.getByRole("link", { name: "我的简历" }).click();
  await expect(page.getByRole("heading", { name: "我的简历" })).toBeVisible();

  await page.getByRole("link", { name: "岗位库" }).click();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();

  const jobUrl = "https://www.zhipin.com/job_detail/demoVue001.html?lid=track";
  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId("open-create-job").click();
    await page.getByTestId("job-company").fill("示例科技");
    await page.getByTestId("job-title").fill("Vue 前端");
    await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
    await page.getByTestId("job-url").fill(jobUrl);
    await page.getByTestId("job-source").fill("boss");
    await page.getByTestId("save-job").click();
    await expect(page.getByRole("heading", { name: "示例科技 · Vue 前端" })).toBeVisible();
    await page.getByRole("link", { name: "岗位库" }).click();
  }

  await expect(page.getByText("该岗位已存在，已打开原记录")).toBeVisible();

  await page.goto("/jobs");
  await page.reload();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
  await expect(page.getByTestId("job-table").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByTestId("job-table").getByText("示例科技")).toBeVisible();
  await expect(page.getByTestId("job-table")).not.toContainText("T08:");
});
