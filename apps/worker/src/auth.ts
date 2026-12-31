import { createLocalJWKSet, createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { Env } from "./env";

export type AuthSuccess = { ok: true; email: string };
export type AuthFailure = { ok: false; status: 401 | 403; code: string; message: string };
export type AuthResult = AuthSuccess | AuthFailure;

const LOCAL_COOKIE = "bar_local_session";

/**
 * 先判断这次请求是不是本人发出的。
 * 生产环境必须校验 Cloudflare Access 发来的身份令牌；本地只有显式打开替身时才走本地登录。
 */
export async function authenticate(request: Request, env: Env): Promise<AuthResult> {
  const mode = (env.AUTH_MODE ?? "access").trim() || "access";

  if (mode === "local") {
    return authenticateLocal(request, env);
  }

  // 生产缺配置时直接拒绝，避免工作台在未保护状态下裸奔。
  if (!env.ACCESS_ISSUER || !env.ACCESS_AUD || !env.OWNER_EMAIL) {
    return {
      ok: false,
      status: 401,
      code: "unauthorized",
      message: "生产访问配置不完整，已拒绝访问",
    };
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion") ?? readCookie(request, "CF_Authorization");
  if (!token) {
    return { ok: false, status: 401, code: "unauthorized", message: "未登录或登录已失效" };
  }

  try {
    const payload = await verifyAccessJwt(token, env);
    const email = readEmail(payload);
    if (!email) {
      return { ok: false, status: 401, code: "unauthorized", message: "身份令牌缺少邮箱" };
    }
    if (email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) {
      return { ok: false, status: 403, code: "forbidden", message: "当前账号无权访问这份私人资料" };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, status: 401, code: "unauthorized", message: "身份校验失败" };
  }
}

export async function createLocalSessionCookie(email: string, env: Env): Promise<string> {
  const secret = env.LOCAL_AUTH_SECRET;
  if (!secret) {
    throw new Error("LOCAL_AUTH_SECRET missing");
  }
  const body = `${email}|${Date.now() + 12 * 60 * 60 * 1000}`;
  const signature = await hmac(secret, body);
  return `${LOCAL_COOKIE}=${encodeURIComponent(`${body}|${signature}`)}; Path=/; HttpOnly; SameSite=Lax`;
}

async function authenticateLocal(request: Request, env: Env): Promise<AuthResult> {
  if (!env.OWNER_EMAIL || !env.LOCAL_AUTH_SECRET) {
    return { ok: false, status: 401, code: "unauthorized", message: "本地登录配置不完整" };
  }

  // 本地测试仍允许用 Access 风格令牌，方便覆盖过期、受众和本人校验。
  const headerToken = request.headers.get("Cf-Access-Jwt-Assertion");
  if (headerToken && env.ACCESS_ISSUER && env.ACCESS_AUD) {
    return authenticateAccessToken(headerToken, env);
  }

  const cookie = readCookie(request, LOCAL_COOKIE);
  if (!cookie) {
    return { ok: false, status: 401, code: "unauthorized", message: "未登录或登录已失效" };
  }
  const parts = cookie.split("|");
  if (parts.length !== 3) {
    return { ok: false, status: 401, code: "unauthorized", message: "未登录或登录已失效" };
  }
  const [email, expiresAt, signature] = parts;
  if (!email || !expiresAt || !signature) {
    return { ok: false, status: 401, code: "unauthorized", message: "未登录或登录已失效" };
  }
  const expected = await hmac(env.LOCAL_AUTH_SECRET, `${email}|${expiresAt}`);
  if (signature !== expected || Number(expiresAt) < Date.now()) {
    return { ok: false, status: 401, code: "unauthorized", message: "未登录或登录已失效" };
  }
  if (email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) {
    return { ok: false, status: 403, code: "forbidden", message: "当前账号无权访问这份私人资料" };
  }
  return { ok: true, email };
}

async function authenticateAccessToken(token: string, env: Env): Promise<AuthResult> {
  try {
    const payload = await verifyAccessJwt(token, env);
    const email = readEmail(payload);
    if (!email) {
      return { ok: false, status: 401, code: "unauthorized", message: "身份令牌缺少邮箱" };
    }
    if (!env.OWNER_EMAIL || email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) {
      return { ok: false, status: 403, code: "forbidden", message: "当前账号无权访问这份私人资料" };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, status: 401, code: "unauthorized", message: "身份校验失败" };
  }
}

async function verifyAccessJwt(token: string, env: Env): Promise<JWTPayload> {
  const issuer = env.ACCESS_ISSUER!;
  const audience = env.ACCESS_AUD!;
  // 测试环境注入本地公钥集，避免请求真实 Cloudflare 证书。
  const jwks = env.ACCESS_JWKS_JSON
    ? createLocalJWKSet(JSON.parse(env.ACCESS_JWKS_JSON) as { keys: JsonWebKey[] })
    : createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer.endsWith("/") ? issuer : `${issuer}/`));

  const { payload } = await jwtVerify(token, jwks, { issuer, audience });
  return payload;
}

function readEmail(payload: JWTPayload): string | null {
  const email = payload.email;
  return typeof email === "string" && email.length > 0 ? email : null;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
