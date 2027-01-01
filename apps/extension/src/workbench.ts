/** 工作台地址存在浏览器本地，不包含任何登录令牌。 */

export const DEFAULT_WORKBENCH_ORIGIN = "http://127.0.0.1:8787";
const STORAGE_KEY = "workbenchOrigin";

export function normalizeWorkbenchOrigin(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export async function readWorkbenchOrigin(): Promise<string> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const value = typeof stored[STORAGE_KEY] === "string" ? stored[STORAGE_KEY] : "";
  return normalizeWorkbenchOrigin(value) ?? DEFAULT_WORKBENCH_ORIGIN;
}

export async function saveWorkbenchOrigin(value: string): Promise<string> {
  const origin = normalizeWorkbenchOrigin(value);
  if (!origin) {
    throw new Error("工作台地址必须是 http 或 https 开头的网址");
  }
  await chrome.storage.local.set({ [STORAGE_KEY]: origin });
  return origin;
}

export function originPermissionPattern(origin: string): string {
  return `${origin}/*`;
}
