import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("login page routing", () => {
  it("serves the workbench shell for /login instead of a development placeholder", async () => {
    const response = await exports.default.fetch("https://resume.example.test/login?next=/jobs");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("开发时请打开 Vite 地址");
    expect(html).toContain("id=\"app\"");
  });
});
