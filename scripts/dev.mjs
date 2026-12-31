import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const workerDir = path.join(root, "apps/worker");
const webDist = path.join(root, "apps/web/dist");
const exampleVars = path.join(workerDir, ".dev.vars.example");
const localVars = path.join(workerDir, ".dev.vars");

// 本地秘密文件不入库。没有时用虚构示例复制一份，方便第一次启动。
if (!existsSync(localVars) && existsSync(exampleVars)) {
  copyFileSync(exampleVars, localVars);
}

// Wrangler 要求静态资源目录存在。开发时页面走 Vite，这里只放一个占位页。
mkdirSync(webDist, { recursive: true });
if (!existsSync(path.join(webDist, "index.html"))) {
  writeFileSync(
    path.join(webDist, "index.html"),
    "<!doctype html><title>请先构建前端</title><p>本地开发请打开 http://127.0.0.1:5173 。</p>",
  );
}

function run(command, args, cwd = root) {
  return spawn(command, args, { cwd, stdio: "inherit", shell: false });
}

const migrate = run("pnpm", ["--filter", "@boring-ai-resume/worker", "db:migrate"]);
migrate.on("exit", (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
  }
  const worker = run("pnpm", ["--filter", "@boring-ai-resume/worker", "dev"]);
  const web = run("pnpm", ["--filter", "@boring-ai-resume/web", "dev"]);
  const stop = () => {
    worker.kill("SIGTERM");
    web.kill("SIGTERM");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
});
