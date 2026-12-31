# boring-ai-resume

私人求职助手。当前完成里程碑 M1：本地工作台、隔离数据库、手动收藏岗位。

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

在岗位库手动新增「示例科技 / Vue 前端」。如果填写同一条 BOSS 职位详情链接，重复保存只会保留一条。刷新后数据仍在。收藏不会调用模型。

## 检查命令

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

`pnpm test` 和 CI 只使用虚构数据与本地模拟，不调用付费模型，不写真实 Notion，不自动部署。

## 数据库

迁移文件在 `apps/worker/migrations/`。本地开发库与测试库隔离。重复执行迁移不会清空已有数据。

## 部署

M1 不包含远程部署。生产环境必须使用 Cloudflare Access，且 `AUTH_MODE` 不能设为 `local`。部署需要用户另行授权。
