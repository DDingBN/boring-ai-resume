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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+]?[\d\s\-()]+$/;

/** 邮箱可留空。非空时必须是常见邮箱格式。 */
export function optionalEmailError(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  return EMAIL_RE.test(trimmed) ? null : "邮箱格式不正确";
}

/** 电话可留空。非空时只接受数字和常见分隔符，并要求足够的数字位数。 */
export function optionalPhoneError(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (!PHONE_RE.test(trimmed) || digits.length < 7 || digits.length > 15) {
    return "电话格式不正确";
  }
  return null;
}

/** 个人资料链接必须是可打开的 http(s) 地址。 */
export function profileLinkError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return isHttpUrl(trimmed) ? null : "链接必须是 http 或 https 地址";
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
  const field = String(issue.path.at(-1) ?? issue.path[0] ?? "");
  const label = FIELD_LABELS[field] ?? field;
  if (issue.message && /[\u4e00-\u9fff]/.test(issue.message)) {
    return issue.message;
  }
  if (field === "sourceUrl") {
    return "来源链接必须是 http 或 https 地址";
  }
  if (field === "links") {
    return "链接必须是 http 或 https 地址";
  }
  if (issue.code === "too_small" || issue.message.includes("Too small") || issue.message.includes(">=1")) {
    return label ? `请填写${label}` : fallback;
  }
  return label ? `${label}格式不正确` : fallback;
}
