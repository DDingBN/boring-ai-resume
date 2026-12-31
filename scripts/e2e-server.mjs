import { copyFileSync, existsSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const workerDir = path.join(root, "apps/worker");
const exampleVars = path.join(workerDir, ".dev.vars.example");
const localVars = path.join(workerDir, ".dev.vars");
const persistDir = path.join(workerDir, ".data/e2e");

if (!existsSync(localVars) && existsSync(exampleVars)) {
  copyFileSync(exampleVars, localVars);
}

// E2E 使用单独的本地库目录，避免污染开发数据，也避免读到上次残留。
rmSync(persistDir, { recursive: true, force: true });

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit" });
    child.on("exit", (code) => {
      if (code === 0) resolve(undefined);
      else reject(new Error(`${command} ${args.join(" ")} failed`));
    });
  });
}

await run("pnpm", ["--filter", "@boring-ai-resume/web", "build"]);
await run("pnpm", [
  "--filter",
  "@boring-ai-resume/worker",
  "exec",
  "wrangler",
  "d1",
  "migrations",
  "apply",
  "boring-ai-resume-local",
  "--local",
  "--force",
  "--persist-to",
  persistDir,
]);

const worker = spawn(
  "pnpm",
  [
    "--filter",
    "@boring-ai-resume/worker",
    "exec",
    "wrangler",
    "dev",
    "--local",
    "--ip",
    "127.0.0.1",
    "--port",
    "8787",
    "--persist-to",
    persistDir,
  ],
  { cwd: root, stdio: "inherit" },
);

const stop = () => worker.kill("SIGTERM");
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
