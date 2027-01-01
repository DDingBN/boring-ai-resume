import { Hono } from "hono";
import { authenticate, createLocalSessionCookie } from "./auth";
import type { Env } from "./env";
import { jsonData, jsonError, type AppContext } from "./http";
import { isAllowedOrigin } from "./origin";
import { createDeepSeekClient } from "./deepseek/client";
import { getProfile, saveProfile } from "./services/profile";
import { getApplication, getApplicationByJob, saveApplication } from "./services/applications";
import { syncApplication } from "./services/notion-sync";
import { getDraft, patchDraft, tailorJob } from "./services/drafts";
import { createVersion, getVersion, listVersions } from "./services/versions";
import { analyzeJob, getJob, listJobs, patchJob, saveJob } from "./services/jobs";
import { createProject, deleteProject, getProject, listProjects, patchProject } from "./services/projects";
import {
  createResume,
  deleteResume,
  generateResumeDraft,
  getResume,
  listResumes,
  parseResumeDraft,
  patchResume,
} from "./services/resumes";

function modelClient(env: Env) {
  return createDeepSeekClient({
    mode: env.MODEL_MODE ?? (env.DEEPSEEK_API_KEY ? "live" : "mock"),
    apiKey: env.DEEPSEEK_API_KEY,
    model: env.DEEPSEEK_MODEL ?? "deepseek-chat",
  });
}

const app = new Hono<{ Bindings: Env; Variables: { requestId: string; ownerEmail: string } }>();

app.use("*", async (c, next) => {
  c.set("requestId", crypto.randomUUID());
  await next();
  const origin = c.req.header("Origin");
  if (origin?.startsWith("chrome-extension://") && isAllowedOrigin(c.req.raw, c.env)) {
    c.header("Access-Control-Allow-Origin", origin);
    c.header("Access-Control-Allow-Credentials", "true");
    c.header("Access-Control-Allow-Headers", "content-type");
    c.header("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,OPTIONS");
    c.header("Vary", "Origin");
  }
});

app.options("/api/*", (c) => c.body(null, 204));

app.onError((error, c) => {
  console.error(JSON.stringify({ requestId: c.get("requestId"), result: "error" }));
  return jsonError(c as AppContext, 500, "internal_error", "服务暂时不可用");
});

app.get("/api/session", async (c) => {
  const auth = await authenticate(c.req.raw, c.env);
  if (!auth.ok) {
    return jsonError(c, auth.status, auth.code, auth.message);
  }
  return jsonData(c, { email: auth.email });
});

app.post("/api/auth/local", async (c) => {
  // 本地登录替身只有显式 AUTH_MODE=local 时可用，生产配置下直接拒绝。
  if ((c.env.AUTH_MODE ?? "access") !== "local") {
    return jsonError(c, 401, "unauthorized", "当前环境不允许本地登录");
  }
  if (!isAllowedOrigin(c.req.raw, c.env)) {
    return jsonError(c, 403, "forbidden", "请求来源不被允许");
  }
  const body = await c.req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  // 按具体原因提示，避免空邮箱、格式错误和无权限都显示同一句话。
  if (!email) {
    return jsonError(c, 400, "invalid_input", "请输入邮箱");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError(c, 400, "invalid_input", "邮箱格式不正确");
  }
  if (!c.env.OWNER_EMAIL || email.toLowerCase() !== c.env.OWNER_EMAIL.toLowerCase()) {
    return jsonError(c, 403, "forbidden", "该账号无权访问此工作台");
  }
  const cookie = await createLocalSessionCookie(email, c.env);
  c.header("Set-Cookie", cookie);
  return jsonData(c, { email });
});

app.post("/api/auth/logout", async (c) => {
  c.header("Set-Cookie", "bar_local_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
  return jsonData(c, { ok: true });
});

app.use("/api/*", async (c, next) => {
  if (
    c.req.method === "OPTIONS" ||
    c.req.path === "/api/session" ||
    c.req.path === "/api/auth/local" ||
    c.req.path === "/api/auth/logout"
  ) {
    await next();
    return;
  }
  if (!isAllowedOrigin(c.req.raw, c.env)) {
    return jsonError(c, 403, "forbidden", "请求来源不被允许");
  }
  const auth = await authenticate(c.req.raw, c.env);
  if (!auth.ok) {
    return jsonError(c, auth.status, auth.code, auth.message);
  }
  c.set("ownerEmail", auth.email);
  await next();
});

app.get("/api/profile", async (c) => jsonData(c, await getProfile(c.env.DB)));

app.put("/api/profile", async (c) => {
  const result = await saveProfile(c.env.DB, await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.profile);
});

app.get("/api/jobs", async (c) => jsonData(c, await listJobs(c.env.DB, c.req.query("q"))));

app.post("/api/jobs", async (c) => {
  // 收藏只写数据库。这里故意不引入模型客户端，保证调用次数为 0。
  const result = await saveJob(c.env.DB, await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.result);
});

app.get("/api/jobs/:id", async (c) => {
  const job = await getJob(c.env.DB, c.req.param("id"));
  if (!job) {
    return jsonError(c, 404, "not_found", "岗位不存在");
  }
  return jsonData(c, job);
});

app.patch("/api/jobs/:id", async (c) => {
  const result = await patchJob(c.env.DB, c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.job);
});

app.post("/api/jobs/:id/analyze", async (c) => {
  const result = await analyzeJob(c.env.DB, modelClient(c.env), c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.analysis);
});

app.post("/api/jobs/:id/tailor", async (c) => {
  const result = await tailorJob(c.env.DB, modelClient(c.env), c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.draft);
});

app.get("/api/jobs/:id/draft", async (c) => {
  const draft = await getDraft(c.env.DB, c.req.param("id"));
  if (!draft) {
    return jsonError(c, 404, "not_found", "还没有定制草稿");
  }
  return jsonData(c, draft);
});

app.patch("/api/jobs/:id/draft", async (c) => {
  const result = await patchDraft(c.env.DB, c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.draft);
});

app.post("/api/jobs/:id/versions", async (c) => {
  const result = await createVersion(c.env.DB, c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.version);
});

app.get("/api/jobs/:id/versions", async (c) => jsonData(c, await listVersions(c.env.DB, c.req.param("id"))));

app.get("/api/versions/:id", async (c) => {
  const version = await getVersion(c.env.DB, c.req.param("id"));
  if (!version) {
    return jsonError(c, 404, "not_found", "简历版本不存在");
  }
  return jsonData(c, version);
});

app.put("/api/jobs/:id/application", async (c) => {
  const result = await saveApplication(c.env.DB, c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.application);
});

app.get("/api/jobs/:id/application", async (c) => {
  const application = await getApplicationByJob(c.env.DB, c.req.param("id"));
  if (!application) {
    return jsonError(c, 404, "not_found", "还没有投递记录");
  }
  return jsonData(c, application);
});

app.get("/api/applications/:id", async (c) => {
  const application = await getApplication(c.env.DB, c.req.param("id"));
  if (!application) {
    return jsonError(c, 404, "not_found", "投递记录不存在");
  }
  return jsonData(c, application);
});

app.post("/api/applications/:id/sync", async (c) => {
  const result = await syncApplication(c.env, c.req.param("id"), await c.req.json().catch(() => ({})));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.application);
});

app.get("/api/projects", async (c) => jsonData(c, await listProjects(c.env.DB)));

app.post("/api/projects", async (c) => {
  // 上传项目只入库，这里不创建模型客户端。
  const result = await createProject(c.env.DB, await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.project);
});

app.get("/api/projects/:id", async (c) => {
  const project = await getProject(c.env.DB, c.req.param("id"));
  if (!project) {
    return jsonError(c, 404, "not_found", "项目不存在");
  }
  return jsonData(c, project);
});

app.patch("/api/projects/:id", async (c) => {
  const result = await patchProject(c.env.DB, c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.project);
});

app.delete("/api/projects/:id", async (c) => {
  const deleted = await deleteProject(c.env.DB, c.req.param("id"));
  if (!deleted) {
    return jsonError(c, 404, "not_found", "项目不存在");
  }
  return jsonData(c, { ok: true });
});

app.get("/api/resumes", async (c) => jsonData(c, await listResumes(c.env.DB)));

app.post("/api/resumes/parse", async (c) => {
  const result = await parseResumeDraft(c.env.DB, modelClient(c.env), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.draft);
});

app.post("/api/resumes/generate", async (c) => {
  const result = await generateResumeDraft(c.env.DB, modelClient(c.env), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.draft);
});

app.post("/api/resumes", async (c) => {
  const result = await createResume(c.env.DB, await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.resume);
});

app.get("/api/resumes/:id", async (c) => {
  const resume = await getResume(c.env.DB, c.req.param("id"));
  if (!resume) {
    return jsonError(c, 404, "not_found", "母版不存在");
  }
  return jsonData(c, resume);
});

app.patch("/api/resumes/:id", async (c) => {
  const result = await patchResume(c.env.DB, c.req.param("id"), await c.req.json().catch(() => null));
  if (!result.ok) {
    return jsonError(c, result.status, result.code, result.message);
  }
  return jsonData(c, result.resume);
});

app.delete("/api/resumes/:id", async (c) => {
  const deleted = await deleteResume(c.env.DB, c.req.param("id"));
  if (!deleted) {
    return jsonError(c, 404, "not_found", "母版不存在");
  }
  return jsonData(c, { ok: true });
});

app.all("/api/*", (c) => jsonError(c, 404, "not_found", "接口不存在"));

app.get("*", async (c) => {
  const path = new URL(c.req.url).pathname;
  // 登录页和它的静态资源必须能在未登录时打开，否则无法进入工作台。
  const isPublicAsset =
    path === "/login" || path === "/favicon.ico" || path === "/favicon.svg" || path.startsWith("/assets/");
  if (!isPublicAsset) {
    const auth = await authenticate(c.req.raw, c.env);
    if (!auth.ok) {
      if (c.env.ASSETS) {
        return c.redirect("/login");
      }
      return jsonError(c, auth.status, auth.code, auth.message);
    }
  }
  return serveWorkbenchPage(c, path);
});

const SPA_SHELL =
  "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"UTF-8\" /><title>Boring AI Resume</title></head><body><div id=\"app\"></div></body></html>";

async function serveWorkbenchPage(c: AppContext, path: string) {
  if (!c.env.ASSETS) {
    return c.html(SPA_SHELL);
  }
  const assetResponse = await c.env.ASSETS.fetch(c.req.raw);
  if (assetResponse.status !== 404) {
    return assetResponse;
  }
  // 打包后的 JS/CSS 找不到时保持 404。页面路由则回退到工作台外壳，
  // 这样即使还没执行前端 build，/login 也不会变成空白 404。
  if (path.startsWith("/assets/")) {
    return assetResponse;
  }
  const indexResponse = await c.env.ASSETS.fetch(new Request(new URL("/index.html", c.req.url)));
  if (indexResponse.ok) {
    return indexResponse;
  }
  return c.html(SPA_SHELL);
}

export default app;
