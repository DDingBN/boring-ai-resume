import type { Env } from "./env";

/** 写请求必须来自配置过的工作台来源，避免别的网站借用浏览器登录态改数据。 */
export function isAllowedOrigin(request: Request, env: Env): boolean {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
    return true;
  }
  const origin = request.headers.get("Origin");
  if (!origin) {
    // 非浏览器客户端在测试里可能不带 Origin。生产浏览器写请求会带。
    return (env.AUTH_MODE ?? "access") === "local" || Boolean(request.headers.get("Cf-Access-Jwt-Assertion"));
  }
  const allowed = (env.APP_ORIGIN ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (allowed.length === 0) {
    return false;
  }
  return allowed.includes(origin);
}
