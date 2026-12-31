import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createTestKeys, signAccessJwt } from "./jwt";

async function withKeys() {
  const keys = await createTestKeys();
  (env as { ACCESS_JWKS_JSON?: string }).ACCESS_JWKS_JSON = JSON.stringify(keys.jwks);
  return keys;
}

describe("T003 private access", () => {
  it("rejects missing identity", async () => {
    const response = await exports.default.fetch("https://resume.example.test/api/profile");
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error.code).toBe("unauthorized");
  });

  it("rejects an expired token", async () => {
    const { privateKey } = await withKeys();
    const token = await signAccessJwt(privateKey, { exp: Math.floor(Date.now() / 1000) - 30 });
    const response = await exports.default.fetch("https://resume.example.test/api/profile", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });
    expect(response.status).toBe(401);
  });

  it("rejects a token with the wrong audience", async () => {
    const { privateKey } = await withKeys();
    const token = await signAccessJwt(privateKey, { aud: "other-audience" });
    const response = await exports.default.fetch("https://resume.example.test/api/profile", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });
    expect(response.status).toBe(401);
  });

  it("rejects a signed-in user who is not the owner", async () => {
    const { privateKey } = await withKeys();
    const token = await signAccessJwt(privateKey, { email: "other@example.test" });
    const response = await exports.default.fetch("https://resume.example.test/api/profile", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });
    expect(response.status).toBe(403);
  });

  it("rejects access when production auth config is missing", async () => {
    const originalMode = env.AUTH_MODE;
    const originalIssuer = env.ACCESS_ISSUER;
    env.AUTH_MODE = "access";
    env.ACCESS_ISSUER = "";
    const response = await exports.default.fetch("https://resume.example.test/api/jobs");
    env.AUTH_MODE = originalMode;
    env.ACCESS_ISSUER = originalIssuer;
    expect(response.status).toBe(401);
  });
});
