import { expect, test } from "@playwright/test";

test("unauthenticated login page does not call private list APIs", async ({ page }) => {
  const unauthorized: string[] = [];
  const errors: string[] = [];
  page.on("response", (response) => {
    if (response.status() === 401) unauthorized.push(response.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "登录工作台" })).toBeVisible();
  await page.waitForTimeout(400);
  expect(unauthorized.filter((url) => url.includes("/api/jobs") || url.includes("/api/resumes"))).toEqual([]);
  expect(errors.filter((item) => !item.includes("favicon"))).toEqual([]);
});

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

  // 并行用例也会写入岗位库。这里用独立公司名和职位链接，只核对本用例自己的去重结果。
  const company = "去重样例科技";
  const jobUrl = "https://www.zhipin.com/job_detail/dedupeVue001.html?lid=track";
  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId("open-create-job").click();
    await page.getByTestId("job-company").fill(company);
    await page.getByTestId("job-title").fill("Vue 前端");
    await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
    await page.getByTestId("job-url").fill(jobUrl);
    await page.getByTestId("job-source").fill("boss");
    await page.getByTestId("save-job").click();
    await expect(page.getByRole("heading", { name: `${company} · Vue 前端` })).toBeVisible();
    await page.getByRole("link", { name: "岗位库" }).click();
  }

  await expect(page.getByText("该岗位已存在，已打开原记录")).toBeVisible();

  await page.goto("/jobs");
  await page.reload();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
  await expect(page.getByTestId("job-list").locator("button").filter({ hasText: company })).toHaveCount(1);
  await expect(page.getByTestId("job-list").getByText(company)).toBeVisible();
  await expect(page.getByTestId("job-list")).not.toContainText("T08:");
});
