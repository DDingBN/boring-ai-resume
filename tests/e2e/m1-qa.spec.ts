import { expect, test } from "@playwright/test";

async function login(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("owner@example.test");
  await page.getByTestId("login-submit").click();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
}

test("login page survives refresh and direct visit with query", async ({ page }) => {
  await page.goto("/login?next=/jobs");
  await expect(page.getByRole("heading", { name: "登录工作台" })).toBeVisible();
  await expect(page.getByTestId("login-email")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "登录工作台" })).toBeVisible();
  await expect(page.getByText("开发时请打开")).toHaveCount(0);
});

test("login errors distinguish empty, invalid, and unauthorized emails", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-error")).toHaveText("请输入邮箱");

  await page.getByTestId("login-email").fill("not-an-email");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-error")).toHaveText("邮箱格式不正确");

  await page.getByTestId("login-email").fill("other@example.test");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-error")).toHaveText("该账号无权访问此工作台");
});

test("job form marks required fields and rejects illegal source URLs", async ({ page }) => {
  await login(page);
  await page.getByTestId("open-create-job").click();
  await expect(page.getByRole("dialog", { name: "手动新增岗位" })).toBeVisible();
  // 必填星号和“公司”在同一个标签里，不能再按整段文本精确匹配“公司”。
  await expect(page.getByRole("dialog", { name: "手动新增岗位" }).getByText("公司")).toBeVisible();
  await page.getByTestId("save-job").click();
  await expect(page.getByTestId("job-save-hint")).toHaveText("请填写公司");

  await page.getByTestId("job-company").fill("示例科技");
  await page.getByTestId("job-title").fill("Vue 前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
  await page.getByTestId("job-url").fill("javascript:alert(1)");
  await page.getByTestId("save-job").click();
  await expect(page.getByTestId("job-save-hint")).toHaveText("来源链接必须是 http 或 https 地址");
});

test("search miss uses a different empty message from an empty library", async ({ page }) => {
  await login(page);
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("示例科技");
  await page.getByTestId("job-title").fill("Vue 前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
  await page.getByTestId("save-job").click();
  await expect(page.getByRole("heading", { name: "示例科技 · Vue 前端" })).toBeVisible();
  await page.getByTestId("open-jd-edit").click();
  await expect(page.getByTestId("confirm-jd-update")).toBeDisabled();
  await page.getByRole("button", { name: "取消" }).click();

  await page.getByRole("link", { name: "岗位库" }).click();
  await page.getByTestId("job-search").fill("不存在的公司XYZ");
  await expect(page.getByTestId("job-empty")).toHaveText("没有找到匹配的岗位");
});

test("mobile job dialog and list stay usable at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.getByTestId("open-create-job").click();
  await expect(page.getByTestId("save-job")).toBeVisible();
  await expect(page.getByTestId("cancel-job")).toBeVisible();
  const saveBox = await page.getByTestId("save-job").boundingBox();
  expect(saveBox).toBeTruthy();
  expect((saveBox?.x ?? 0) + (saveBox?.width ?? 0)).toBeLessThanOrEqual(375);

  await page.getByTestId("cancel-job").click();
  await page.getByTestId("open-create-job").click();
  await page.getByTestId("job-company").fill("示例科技");
  await page.getByTestId("job-title").fill("Vue 前端");
  await page.getByTestId("job-jd").fill("负责 Vue3 页面开发，了解 SSE。");
  await page.getByTestId("save-job").click();
  // 保存完成后才会进入详情。如果这时立刻点岗位库，晚到的跳转会把列表重新顶回详情。
  await expect(page.getByTestId("job-detail")).toBeVisible();
  await page.getByRole("link", { name: "岗位库" }).click();
  await expect(page.getByTestId("job-list")).toBeVisible();
  await expect(page.getByTestId("job-list")).toContainText("示例科技");
  await page.getByTestId("job-list").getByText("示例科技").first().click();
  await expect(page.getByTestId("back-to-list")).toBeVisible();
  await page.getByTestId("back-to-list").click();
  await expect(page.getByTestId("job-list")).toBeVisible();
});

test("logout returns to the login page", async ({ page }) => {
  await login(page);
  await page.getByTestId("logout").click();
  await expect(page.getByRole("heading", { name: "登录工作台" })).toBeVisible();
});
