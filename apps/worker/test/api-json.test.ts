import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("T001 API errors", () => {
  it("returns JSON for unknown API routes instead of SPA HTML", async () => {
    const response = await exports.default.fetch("https://resume.example.test/api/does-not-exist");
    expect(response.headers.get("content-type") ?? "").toContain("application/json");
    const body = await response.json();
    expect(body).toEqual({
      error: {
        code: expect.any(String),
        message: expect.any(String),
        requestId: expect.any(String),
      },
    });
    expect(JSON.stringify(body)).not.toContain("<html");
  });
});
