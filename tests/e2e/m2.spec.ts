import { expect, test } from "@playwright/test";

async function login(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("owner@example.test");
  await page.getByTestId("login-submit").click();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
}

async function openProfile(page: import("@playwright/test").Page) {
  // 等资料读完再填写，避免后到的加载结果把刚输入的姓名盖掉。
  const loaded = page.waitForResponse(
    (response) => response.url().includes("/api/profile") && response.request().method() === "GET" && response.ok(),
  );
  await page.getByRole("link", { name: "个人资料" }).click();
  await loaded;
  await expect(page.getByTestId("profile-name")).toBeVisible();
}

test("profile can be saved and projects upload stays disabled", async ({ page }) => {
  await login(page);
  await openProfile(page);
  await page.getByTestId("profile-name").fill("张三");
  await page.getByTestId("profile-city").fill("上海");
  await page.getByTestId("add-work").click();
  await page.getByTestId("work-company-0").fill("示例科技");
  await page.getByTestId("save-profile").click();
  await expect(page.getByText("个人资料已保存")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("profile-name")).toHaveValue("张三");

  await page.getByTestId("open-upload-project").click();
  await page.getByTestId("project-name").fill("订单列表");
  await page.getByTestId("project-file").setInputFiles({
    name: "order.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# 订单列表\n本人定位长列表瓶颈并接入团队封装的虚拟滚动组件\n<script>alert(1)</script>"),
  });
  await expect(page.getByTestId("project-preview").or(page.locator(".md-preview"))).toContainText("<script>alert(1)</script>");
  await page.getByTestId("save-project").click();
  await expect(page.getByText("已停用")).toBeVisible();
  await expect(page.locator("script", { hasText: "alert(1)" })).toHaveCount(0);
});

test("paste import works without project markdown and survives refresh", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "我的简历" }).click();
  await expect(page.getByTestId("resume-empty")).toBeVisible();
  await page.getByTestId("open-import").click();
  await page.getByTestId("resume-paste").fill(
    "张三\n电话：13800138000\n邮箱：zhangsan@example.test\n示例科技 前端\n负责订单列表页面",
  );
  await page.getByTestId("parse-resume").click();
  await expect(page.getByTestId("a4-preview")).toBeVisible();
  await page.getByTestId("resume-summary").fill("参与订单模块开发，负责列表页面");
  await page.getByTestId("save-resume").click();
  await expect(page.getByText("母版已保存")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("resume-summary")).toHaveValue("参与订单模块开发，负责列表页面");
  await expect(page.getByTestId("a4-preview")).toContainText("张三");
  const listed = await page.request.get("/api/resumes");
  const resumes = (await listed.json()).data as Array<{ name: string; isDefault: boolean }>;
  expect(resumes.find((item) => item.name === "导入的母版")?.isDefault).toBe(true);
  await page.getByRole("link", { name: "我的简历" }).click();
  await expect(page.locator("article").filter({ hasText: "导入的母版" }).getByText("默认母版")).toBeVisible();
  await expect(page.locator(".side-card")).toContainText("导入的母版");
});

test("profile rejects illegal email, phone and javascript links", async ({ page }) => {
  await login(page);
  await openProfile(page);
  await page.getByTestId("profile-email").fill("not-an-email");
  await page.getByTestId("profile-phone").fill("not-a-phone");
  await page.getByTestId("profile-links").fill("javascript:alert(1)");
  await page.getByTestId("save-profile").click();
  await expect(page.getByTestId("profile-email-error")).toHaveText("邮箱格式不正确");
  await expect(page.getByTestId("profile-phone-error")).toHaveText("电话格式不正确");
  await expect(page.getByTestId("profile-links-error")).toHaveText("链接必须是 http 或 https 地址");
  await page.reload();
  await expect(page.getByTestId("profile-email")).not.toHaveValue("not-an-email");
});

test("corrupt json resume is rejected before draft preview", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "我的简历" }).click();
  await page.getByTestId("open-import").click();
  await page.getByTestId("resume-file").setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{ this is not json"),
  });
  await expect(page.getByTestId("import-hint")).toHaveText("JSON 文件格式损坏，无法解析");
  await page.getByTestId("parse-resume").click();
  await expect(page.getByTestId("import-hint")).toHaveText("JSON 文件格式损坏，无法解析");
  await expect(page).not.toHaveURL(/\/resumes\/draft/);
});

test("favicon.ico is served", async ({ request }) => {
  const response = await request.get("/favicon.ico");
  expect(response.status()).toBe(200);
});

test("placeholder blocks print and master print does not claim an application", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "我的简历" }).click();
  await page.getByTestId("open-import").click();
  await page.getByTestId("resume-paste").fill("示例科技 前端\n负责订单列表页面");
  await page.getByTestId("parse-resume").click();
  await page.getByTestId("resume-summary").fill("成果 [待补充] TODO");
  await page.getByTestId("print-resume").click();
  await expect(page.getByTestId("resume-hint")).toContainText("占位符");
  await page.getByTestId("resume-summary").fill("参与订单模块开发");
  await expect(page.getByTestId("resume-hint")).toHaveCount(0);
});

test("resume pages stay usable at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.getByRole("link", { name: "我的简历" }).click();
  await page.getByTestId("open-import").click();
  await expect(page.getByTestId("parse-resume")).toBeVisible();
  const box = await page.getByTestId("parse-resume").boundingBox();
  expect(box).toBeTruthy();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375);
});
