# boring-ai-resume

私人求职助手。当前完成里程碑 M4：可用插件从 BOSS 直聘收藏岗位，并在确认投递后同步到个人 Notion。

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

默认 `NOTION_MODE=mock`，确认投递后走内存看板替身。未配置时返回 `unconfigured`，本地记录仍保留。真实联调再设置 `NOTION_MODE=live`、`NOTION_TOKEN`，以及 `NOTION_DATA_SOURCE_ID` 或 `NOTION_DATABASE_ID`。

## 加载插件

```bash
pnpm --filter @boring-ai-resume/extension build
```

在 Chrome 打开 `chrome://extensions`，启用开发者模式，加载 `apps/extension/.output/chrome-mv3`。弹窗里可改工作台地址，默认 `http://127.0.0.1:8787`。只在你点击插件时读取当前页。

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

M4 已接入 Notion 同步代码，但默认不写真实看板。生产环境必须使用 Cloudflare Access，且 `AUTH_MODE` 不能设为 `local`。部署和真实 Notion 联调需要用户另行授权。
