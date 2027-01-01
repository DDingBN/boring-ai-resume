import { expect, test, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("owner@example.test");
  await page.getByTestId("login-submit").click();
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
}

async function apiJson(page: Page, path: string, init: { method?: string; data?: unknown } = {}) {
  const response = await page.request.fetch(path, {
    method: init.method ?? "GET",
    headers: {
      Origin: "http://127.0.0.1:8787",
      ...(init.data ? { "content-type": "application/json" } : {}),
    },
    data: init.data,
  });
  expect(response.ok(), `${init.method ?? "GET"} ${path} -> ${response.status()}`).toBeTruthy();
  return response.json();
}

test("leaving the jobs page is not cancelled by the delayed auto-open of the first job", async ({ page }) => {
  await login(page);
  await apiJson(page, "/api/jobs", {
    method: "POST",
    data: {
      company: "导航竞态科技",
      title: "前端",
      jdText: "负责 Vue3 页面开发。",
    },
  });

  // 岗位列表故意晚到，模拟登录后立刻点侧栏时列表请求还在路上。
  await page.route("**/api/jobs", async (route) => {
    if (route.request().method() === "GET") {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    await route.continue();
  });

  await page.goto("/jobs");
  await expect(page.getByRole("heading", { name: "岗位库" })).toBeVisible();
  await page.getByRole("link", { name: "个人资料" }).click();
  await expect(page.getByRole("heading", { name: "个人资料" })).toBeVisible();
  await expect(page).toHaveURL(/\/profile$/);
});

test("profile edits are kept when the initial profile load finishes late", async ({ page }) => {
  await login(page);
  const current = await apiJson(page, "/api/profile");
  await apiJson(page, "/api/profile", {
    method: "PUT",
    data: {
      basics: { name: "" },
      education: [],
      work: [],
      revision: current.data.revision,
    },
  });

  await page.route("**/api/profile", async (route) => {
    if (route.request().method() === "GET") {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await route.continue();
  });

  await page.getByRole("link", { name: "个人资料" }).click();
  await expect(page.getByTestId("profile-name")).toBeVisible();
  await page.getByTestId("profile-name").fill("张三");
  await page.getByTestId("save-profile").click();
  await expect(page.getByText("个人资料已保存")).toBeVisible();
  await page.unroute("**/api/profile");
  await page.reload();
  await expect(page.getByTestId("profile-name")).toHaveValue("张三");
});

test("export waits until the latest accept decision is saved", async ({ page }) => {
  await login(page);

  const project = (await apiJson(page, "/api/projects", {
    method: "POST",
    data: {
      name: "竞态订单列表",
      markdown: "本人定位长列表瓶颈并接入团队封装的虚拟滚动组件，未参与 SSE，无性能数字。",
    },
  })).data;
  await apiJson(page, `/api/projects/${project.id}`, {
    method: "PATCH",
    data: { enabled: true, revision: project.revision },
  });

  const resume = (await apiJson(page, "/api/resumes", {
    method: "POST",
    data: {
      name: "竞态母版",
      body: {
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
        pageTarget: 1,
      },
    },
  })).data;

  const job = (await apiJson(page, "/api/jobs", {
    method: "POST",
    data: {
      company: "导出竞态科技",
      title: "Vue 前端",
      jdText: "负责 Vue3 页面开发，了解 SSE。",
    },
  })).data.job;
  await apiJson(page, `/api/jobs/${job.id}/analyze`, {
    method: "POST",
    data: { jdRevision: job.jdRevision },
  });
  const draft = (await apiJson(page, `/api/jobs/${job.id}/tailor`, {
    method: "POST",
    data: {
      resumeId: resume.id,
      resumeRevision: resume.revision,
      jdRevision: job.jdRevision,
    },
  })).data;
  await apiJson(page, `/api/jobs/${job.id}/versions`, {
    method: "POST",
    data: { draftRevision: draft.revision },
  });

  await page.goto(`/jobs/${job.id}`);
  await expect(page.getByTestId("review-panel")).toBeVisible();
  await expect(page.getByTestId("version-list")).toContainText("V1");

  await page.route("**/api/jobs/*/draft", async (route) => {
    if (route.request().method() === "PATCH") {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    await route.continue();
  });

  await page.locator("[data-testid^='accept-']").first().click();
  await page.getByTestId("export-job").click();
  await expect(page.getByTestId("version-list")).toContainText("V2");

  const versions = (await apiJson(page, `/api/jobs/${job.id}/versions`)).data as Array<{
    versionNo: number;
    body: { projects: Array<{ bullets: Array<{ text: string }> }> };
  }>;
  const v2 = versions.find((item) => item.versionNo === 2);
  expect(v2?.body.projects[0]?.bullets[0]?.text ?? "").toContain("虚拟滚动");
});
