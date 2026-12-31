import type { ZodError } from "zod";

/** 只接受浏览器能安全打开的网页地址。javascript: 这类协议一律拒绝。 */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const FIELD_LABELS: Record<string, string> = {
  company: "公司",
  title: "岗位",
  jdText: "JD 正文",
  sourceUrl: "来源链接",
  source: "来源",
  email: "邮箱",
  name: "名称",
  markdown: "项目内容",
  phone: "电话",
  city: "城市",
  basics: "基础资料",
};

/** 把校验失败转成用户能看懂的字段提示，避免只说“格式不正确”。 */
export function formatValidationMessage(error: ZodError, fallback: string): string {
  const issue = error.issues[0];
  if (!issue) {
    return fallback;
  }
  const field = String(issue.path[0] ?? "");
  const label = FIELD_LABELS[field] ?? field;
  if (field === "sourceUrl") {
    return "来源链接必须是 http 或 https 地址";
  }
  if (issue.code === "too_small" || issue.message.includes("Too small") || issue.message.includes(">=1")) {
    return label ? `请填写${label}` : fallback;
  }
  return label ? `${label}格式不正确` : fallback;
}
