import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";

const mutableEnv = env as { AUTH_MODE?: string; OWNER_EMAIL?: string; LOCAL_AUTH_SECRET?: string };
const originalMode = mutableEnv.AUTH_MODE;

afterEach(() => {
  mutableEnv.AUTH_MODE = originalMode;
});

async function localLogin(email: unknown) {
  mutableEnv.AUTH_MODE = "local";
  return exports.default.fetch("https://resume.example.test/api/auth/local", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Origin: "https://resume.example.test",
    },
    body: JSON.stringify({ email }),
  });
}

describe("local login error messages", () => {
  it("asks for an email when the value is empty or blank", async () => {
    for (const email of ["", "   "]) {
      const response = await localLogin(email);
      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error.message).toBe("请输入邮箱");
    }
  });

  it("rejects a malformed email", async () => {
    const response = await localLogin("not-an-email");
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toBe("邮箱格式不正确");
  });

  it("rejects a non-owner email with a permission message", async () => {
    const response = await localLogin("other@example.test");
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.message).toBe("该账号无权访问此工作台");
  });
});
