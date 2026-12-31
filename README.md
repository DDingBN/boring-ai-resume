# boring-ai-resume

私人求职助手。当前完成里程碑 M3：分析 JD、审核定制建议、导出岗位快照，并记录实际投递版本。

产品行为以 `docs/boring-ai-resume-PRD.md` 为准，工程实现以 `docs/boring-ai-resume-Spec.md` 为准。

## 环境

- Node.js 22
- pnpm 10.33.4

本仓库是公开仓库。不要把真实简历、API Key、Token 或个人资料写进代码、测试、日志或构建产物。本地只用虚构数据和隔离数据库。

## 安装

```bash
pnpm install
```

## 本地启动

```bash
pnpm dev
```

这会：

1. 如缺少 `apps/worker/.dev.vars`，用虚构示例复制一份
2. 对本地隔离 D1 执行迁移
3. 启动 Worker（http://127.0.0.1:8787）和前端（http://127.0.0.1:5173）

浏览器打开 http://127.0.0.1:5173 。本地登录邮箱是 `owner@example.test`。

未登录访问 `/api/*` 会返回 JSON 401。三个页面是：

- 个人资料 `/profile`
- 我的简历 `/resumes`
- 岗位库 `/jobs`

默认 `MODEL_MODE=mock`，导入和生成走本地模拟结果，不调用真实 DeepSeek。需要真实模型时，在未提交的 `.dev.vars` 里设置 `MODEL_MODE=live` 和 `DEEPSEEK_API_KEY`。

## 检查命令

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

`pnpm test` 和 CI 只使用虚构数据与本地模拟，不调用付费模型，不写真实 Notion，不自动部署。未执行前端 build 时，`pnpm test` 也应通过。

## 数据库

迁移文件在 `apps/worker/migrations/`。本地开发库与测试库隔离。重复执行迁移不会清空已有数据。

## 部署

M3 不包含远程部署，也不接入真实 Notion 同步。生产环境必须使用 Cloudflare Access，且 `AUTH_MODE` 不能设为 `local`。部署需要用户另行授权。
