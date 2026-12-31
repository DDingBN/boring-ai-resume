import { env, exports } from "cloudflare:workers";
import { SignJWT, generateKeyPair } from "jose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestKeys, signAccessJwt } from "./jwt";

const APP = "https://resume.example.test";
const OWNER = "owner@example.test";
const OTHER = "intruder@example.test";
const ISSUER = "https://example.cloudflareaccess.com";
const AUD = "test-audience";
const PRIVATE_NAME = "虚构机主甲";
const PRIVATE_COMPANY = "示例科技";
const PRIVATE_JD = "负责 Vue3 页面开发，了解 SSE。";

type MutableEnv = {
  AUTH_MODE?: string;
  OWNER_EMAIL?: string;
  ACCESS_ISSUER?: string;
  ACCESS_AUD?: string;
  ACCESS_JWKS_JSON?: string;
  LOCAL_AUTH_SECRET?: string;
  APP_ORIGIN?: string;
};

const mutableEnv = env as MutableEnv;

const defaults = {
  AUTH_MODE: mutableEnv.AUTH_MODE,
  OWNER_EMAIL: mutableEnv.OWNER_EMAIL,
  ACCESS_ISSUER: mutableEnv.ACCESS_ISSUER,
  ACCESS_AUD: mutableEnv.ACCESS_AUD,
  ACCESS_JWKS_JSON: mutableEnv.ACCESS_JWKS_JSON,
  LOCAL_AUTH_SECRET: mutableEnv.LOCAL_AUTH_SECRET,
  APP_ORIGIN: mutableEnv.APP_ORIGIN,
};

type JsonBody = {
  data?: unknown;
  error?: { code?: unknown; message?: unknown; requestId?: unknown };
};

function restoreEnv() {
  mutableEnv.AUTH_MODE = defaults.AUTH_MODE;
  mutableEnv.OWNER_EMAIL = defaults.OWNER_EMAIL;
  mutableEnv.ACCESS_ISSUER = defaults.ACCESS_ISSUER;
  mutableEnv.ACCESS_AUD = defaults.ACCESS_AUD;
  mutableEnv.ACCESS_JWKS_JSON = defaults.ACCESS_JWKS_JSON;
  mutableEnv.LOCAL_AUTH_SECRET = defaults.LOCAL_AUTH_SECRET;
  mutableEnv.APP_ORIGIN = defaults.APP_ORIGIN;
}

async function parseJson(response: Response): Promise<JsonBody> {
  const contentType = response.headers.get("content-type") ?? "";
  expect(contentType).toContain("application/json");
  const text = await response.text();
  expect(text).not.toMatch(/<html/i);
  return JSON.parse(text) as JsonBody;
}

function expectErrorEnvelope(body: JsonBody) {
  expect(body.data).toBeUndefined();
  expect(body.error).toEqual({
    code: expect.any(String),
    message: expect.any(String),
    requestId: expect.any(String),
  });
  expect(String(body.error?.code).length).toBeGreaterThan(0);
  expect(String(body.error?.requestId).length).toBeGreaterThan(0);
}

function expectNoPrivateLeak(payload: unknown) {
  const text = JSON.stringify(payload);
  expect(text).not.toContain(PRIVATE_NAME);
  expect(text).not.toContain(PRIVATE_JD);
  expect(text).not.toContain("DEEPSEEK_API_KEY");
  expect(text).not.toContain("NOTION_TOKEN");
}

async function workerFetch(path: string, init: RequestInit = {}) {
  return exports.default.fetch(`${APP}${path}`, init);
}

async function installJwks() {
  const keys = await createTestKeys();
  mutableEnv.ACCESS_JWKS_JSON = JSON.stringify(keys.jwks);
  return keys;
}

function accessHeaders(token?: string, extra: Record<string, string> = {}) {
  const headers = new Headers(extra);
  if (token) {
    headers.set("Cf-Access-Jwt-Assertion", token);
  }
  if (!headers.has("Origin")) {
    headers.set("Origin", APP);
  }
  return headers;
}

async function plantPrivateProfile() {
  const now = "2026-01-01T00:00:00.000Z";
  const basics = JSON.stringify({ name: PRIVATE_NAME, email: OWNER, phone: "13800000000" });
  await env.DB.prepare("UPDATE profiles SET basics_json = ?, updated_at = ?").bind(basics, now).run();
}

async function seedPrivateRows() {
  const now = "2026-01-01T00:00:00.000Z";
  await plantPrivateProfile();
  await env.DB.prepare(
    `INSERT OR REPLACE INTO jobs (
      id, company, title, jd_text, source, source_url, dedupe_key, salary, city,
      jd_revision, analysis_json, analysis_revision, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      "job-private-1",
      PRIVATE_COMPANY,
      "Vue 前端",
      PRIVATE_JD,
      "manual",
      null,
      null,
      null,
      null,
      1,
      null,
      null,
      1,
      now,
      now,
    )
    .run();
}

async function jobCount() {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs").first<{ n: number }>();
  return row?.n ?? 0;
}

async function profileDump() {
  const rows = await env.DB.prepare("SELECT basics_json FROM profiles").all<{ basics_json: string }>();
  return JSON.stringify(rows.results ?? []);
}

function cookieHeaderFrom(response: Response) {
  const cookies =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  if (cookies.length === 0) {
    const single = response.headers.get("set-cookie");
    return single ? single.split(";")[0] : "";
  }
  return cookies.map((item) => item.split(";")[0]).join("; ");
}

beforeEach(async () => {
  restoreEnv();
  await seedPrivateRows();
});

afterEach(() => {
  restoreEnv();
});

describe("T003 / A11 unauthenticated API access", () => {
  it("rejects missing identity on private reads with JSON 401 and no private data", async () => {
    for (const path of ["/api/session", "/api/profile", "/api/jobs", "/api/resumes", "/api/projects"]) {
      const response = await workerFetch(path);
      expect(response.status, path).toBe(401);
      const body = await parseJson(response);
      expectErrorEnvelope(body);
      expectNoPrivateLeak(body);
      expect(JSON.stringify(body)).not.toContain(PRIVATE_COMPANY);
    }
  });

  it("rejects missing identity on private writes and leaves D1 unchanged", async () => {
    const beforeJobs = await jobCount();
    const put = await workerFetch("/api/profile", {
      method: "PUT",
      headers: { "content-type": "application/json", Origin: APP },
      body: JSON.stringify({
        basics: { name: "不应写入", email: "attacker@example.test" },
        education: [],
        work: [],
        revision: 1,
      }),
    });
    expect(put.status).toBe(401);
    expectErrorEnvelope(await parseJson(put));
    expect(await profileDump()).not.toContain("不应写入");
    expect(await profileDump()).not.toContain("attacker@example.test");

    const post = await workerFetch("/api/jobs", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: APP },
      body: JSON.stringify({
        company: "不应入库科技",
        title: "Vue 前端",
        jdText: PRIVATE_JD,
        source: "manual",
      }),
    });
    expect(post.status).toBe(401);
    expectErrorEnvelope(await parseJson(post));
    expect(await jobCount()).toBe(beforeJobs);
    const leaked = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs WHERE company = ?")
      .bind("不应入库科技")
      .first<{ n: number }>();
    expect(leaked?.n).toBe(0);
  });
});

describe("T003 / A11 Cloudflare Access JWT", () => {
  it("accepts a valid owner token for session and private reads", async () => {
    const { privateKey } = await installJwks();
    const token = await signAccessJwt(privateKey);
    const session = await workerFetch("/api/session", { headers: accessHeaders(token) });
    expect(session.status).toBe(200);
    const sessionBody = await parseJson(session);
    expect(sessionBody.data).toBeDefined();
    expect(sessionBody.error).toBeUndefined();
    expect(JSON.stringify(sessionBody)).not.toContain(token);

    const jobs = await workerFetch("/api/jobs", { headers: accessHeaders(token) });
    expect(jobs.status).not.toBe(401);
    expect(jobs.status).not.toBe(403);
    const jobsBody = await parseJson(jobs);
    expect(jobsBody.data).toBeDefined();
    expect(JSON.stringify(jobsBody)).toContain(PRIVATE_COMPANY);
    expect(JSON.stringify(jobsBody)).toContain(PRIVATE_JD);
  });

  it("rejects a malformed assertion as unauthenticated", async () => {
    await installJwks();
    const response = await workerFetch("/api/profile", {
      headers: accessHeaders("not-a-jwt"),
    });
    expect(response.status).toBe(401);
    const body = await parseJson(response);
    expectErrorEnvelope(body);
    expectNoPrivateLeak(body);
  });

  it("rejects a token signed by an unknown key", async () => {
    await installJwks();
    const other = await generateKeyPair("RS256");
    const token = await signAccessJwt(other.privateKey);
    const response = await workerFetch("/api/jobs", { headers: accessHeaders(token) });
    expect(response.status).toBe(401);
    const body = await parseJson(response);
    expectErrorEnvelope(body);
    expect(JSON.stringify(body)).not.toContain(PRIVATE_COMPANY);
  });

  it("rejects an expired owner token", async () => {
    const { privateKey } = await installJwks();
    const token = await signAccessJwt(privateKey, {
      exp: Math.floor(Date.now() / 1000) - 120,
    });
    const response = await workerFetch("/api/profile", { headers: accessHeaders(token) });
    expect(response.status).toBe(401);
    const body = await parseJson(response);
    expectErrorEnvelope(body);
    expectNoPrivateLeak(body);
  });

  it("rejects a token with the wrong issuer", async () => {
    const { privateKey } = await installJwks();
    const token = await signAccessJwt(privateKey, { iss: "https://evil.example.test" });
    const response = await workerFetch("/api/profile", { headers: accessHeaders(token) });
    expect(response.status).toBe(401);
    expectErrorEnvelope(await parseJson(response));
  });

  it("rejects a token with the wrong audience", async () => {
    const { privateKey } = await installJwks();
    const token = await signAccessJwt(privateKey, { aud: "other-audience" });
    const response = await workerFetch("/api/jobs", { headers: accessHeaders(token) });
    expect(response.status).toBe(401);
    const body = await parseJson(response);
    expectErrorEnvelope(body);
    expect(JSON.stringify(body)).not.toContain(PRIVATE_COMPANY);
  });

  it("rejects a valid Access identity that is not the owner with 403 and no write", async () => {
    const { privateKey } = await installJwks();
    const token = await signAccessJwt(privateKey, { email: OTHER });
    const read = await workerFetch("/api/profile", { headers: accessHeaders(token) });
    expect(read.status).toBe(403);
    const readBody = await parseJson(read);
    expectErrorEnvelope(readBody);
    expectNoPrivateLeak(readBody);

    const beforeJobs = await jobCount();
    const write = await workerFetch("/api/jobs", {
      method: "POST",
      headers: accessHeaders(token, { "content-type": "application/json" }),
      body: JSON.stringify({
        company: "越权写入科技",
        title: "Vue 前端",
        jdText: PRIVATE_JD,
        source: "manual",
      }),
    });
    expect(write.status).toBe(403);
    expectErrorEnvelope(await parseJson(write));
    expect(await jobCount()).toBe(beforeJobs);
  });

  it("rejects a token that omits the email claim", async () => {
    const { privateKey } = await installJwks();
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setIssuer(ISSUER)
      .setAudience(AUD)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(privateKey);
    const response = await workerFetch("/api/session", { headers: accessHeaders(token) });
    expect([401, 403]).toContain(response.status);
    expectErrorEnvelope(await parseJson(response));
  });

  it("rejects an unsigned alg=none token", async () => {
    await installJwks();
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        email: OWNER,
        iss: ISSUER,
        aud: AUD,
        iat: now,
        exp: now + 3600,
      }),
    ).toString("base64url");
    const token = `${header}.${payload}.`;
    const response = await workerFetch("/api/profile", { headers: accessHeaders(token) });
    expect(response.status).toBe(401);
    const body = await parseJson(response);
    expectErrorEnvelope(body);
    expectNoPrivateLeak(body);
  });
});

describe("T003 production config and local double isolation", () => {
  it("treats missing AUTH_MODE as production and rejects local login", async () => {
    delete mutableEnv.AUTH_MODE;
    const login = await workerFetch("/api/auth/local", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: APP },
      body: JSON.stringify({ email: OWNER }),
    });
    expect(login.status).not.toBe(200);
    const loginBody = await parseJson(login);
    expect(loginBody.data).toBeUndefined();

    const session = await workerFetch("/api/session", {
      headers: { Cookie: cookieHeaderFrom(login) },
    });
    expect(session.status).toBe(401);
    expectErrorEnvelope(await parseJson(session));
  });

  it("rejects local login when AUTH_MODE=access", async () => {
    mutableEnv.AUTH_MODE = "access";
    const login = await workerFetch("/api/auth/local", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: APP },
      body: JSON.stringify({ email: OWNER }),
    });
    expect(login.status).not.toBe(200);
    const body = await parseJson(login);
    expect(body.data).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(PRIVATE_NAME);
  });

  it("does not enable the local double for AUTH_MODE values other than exact local", async () => {
    for (const mode of ["LOCAL", "Local", "test", "dev", ""]) {
      mutableEnv.AUTH_MODE = mode;
      const login = await workerFetch("/api/auth/local", {
        method: "POST",
        headers: { "content-type": "application/json", Origin: APP },
        body: JSON.stringify({ email: OWNER }),
      });
      expect(login.status, mode).not.toBe(200);
    }
  });

  it("rejects owner Access JWT when production issuer, audience, or owner email is missing", async () => {
    const cases: Array<keyof MutableEnv> = ["ACCESS_ISSUER", "ACCESS_AUD", "OWNER_EMAIL"];
    for (const key of cases) {
      restoreEnv();
      mutableEnv.AUTH_MODE = "access";
      const keys = await installJwks();
      const freshToken = await signAccessJwt(keys.privateKey);
      mutableEnv[key] = "";
      const response = await workerFetch("/api/profile", { headers: accessHeaders(freshToken) });
      expect(response.status, key).not.toBe(200);
      expect([401, 403, 500, 503]).toContain(response.status);
      const body = await parseJson(response);
      expect(body.data).toBeUndefined();
      expectNoPrivateLeak(body);
    }
  });

  it("allows the local double only when AUTH_MODE=local is explicit", async () => {
    mutableEnv.AUTH_MODE = "local";
    const login = await workerFetch("/api/auth/local", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: APP },
      body: JSON.stringify({ email: OWNER }),
    });
    expect(login.status).toBe(200);
    const loginBody = await parseJson(login);
    expect(loginBody.data).toBeDefined();
    expect(loginBody.error).toBeUndefined();

    const cookie = cookieHeaderFrom(login);
    expect(cookie.length).toBeGreaterThan(0);
    const setCookie =
      typeof login.headers.getSetCookie === "function"
        ? login.headers.getSetCookie().join("\n")
        : (login.headers.get("set-cookie") ?? "");
    expect(setCookie.toLowerCase()).toContain("httponly");

    const session = await workerFetch("/api/session", {
      headers: { Cookie: cookie, Origin: APP },
    });
    expect(session.status).toBe(200);
    const sessionBody = await parseJson(session);
    expect(sessionBody.data).toBeDefined();

    const jobs = await workerFetch("/api/jobs", {
      headers: { Cookie: cookie, Origin: APP },
    });
    expect(jobs.status).not.toBe(401);
    expect(jobs.status).not.toBe(403);
    expect(JSON.stringify(await parseJson(jobs))).toContain(PRIVATE_COMPANY);
  });

  it("rejects local login for a non-owner email and does not create a usable session", async () => {
    mutableEnv.AUTH_MODE = "local";
    const login = await workerFetch("/api/auth/local", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: APP },
      body: JSON.stringify({ email: OTHER }),
    });
    expect([401, 403]).toContain(login.status);
    const loginBody = await parseJson(login);
    expect(loginBody.data).toBeUndefined();

    const session = await workerFetch("/api/session", {
      headers: { Cookie: cookieHeaderFrom(login), Origin: APP },
    });
    expect(session.status).toBe(401);
    const profile = await workerFetch("/api/profile", {
      headers: { Cookie: cookieHeaderFrom(login), Origin: APP },
    });
    expect(profile.status).toBe(401);
    expectNoPrivateLeak(await parseJson(profile));
  });

  it("rejects local login with a missing email", async () => {
    mutableEnv.AUTH_MODE = "local";
    const login = await workerFetch("/api/auth/local", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: APP },
      body: JSON.stringify({}),
    });
    expect(login.status).toBeGreaterThanOrEqual(400);
    expect(login.status).not.toBe(200);
    const body = await parseJson(login);
    expect(body.data).toBeUndefined();
  });
});

describe("T003 write origin isolation", () => {
  it("rejects an authenticated cross-site write and leaves D1 unchanged", async () => {
    const { privateKey } = await installJwks();
    const token = await signAccessJwt(privateKey);
    const beforeJobs = await jobCount();
    const response = await workerFetch("/api/jobs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Origin: "https://evil.example.test",
        "Cf-Access-Jwt-Assertion": token,
      },
      body: JSON.stringify({
        company: "跨站写入科技",
        title: "Vue 前端",
        jdText: PRIVATE_JD,
        source: "manual",
      }),
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).not.toBe(200);
    const body = await parseJson(response);
    expect(body.data).toBeUndefined();
    expect(await jobCount()).toBe(beforeJobs);
    const leaked = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs WHERE company = ?")
      .bind("跨站写入科技")
      .first<{ n: number }>();
    expect(leaked?.n).toBe(0);
  });
});

describe("T003 / A11 unauthenticated workbench pages", () => {
  it("does not expose seeded private profile or job text on workbench routes", async () => {
    for (const path of ["/", "/profile", "/resumes", "/jobs", "/jobs/job-private-1"]) {
      const response = await workerFetch(path);
      const text = await response.text();
      expect(text, path).not.toContain(PRIVATE_NAME);
      expect(text, path).not.toContain(PRIVATE_JD);
      expect(text, path).not.toContain("13800000000");
    }
  });
});

