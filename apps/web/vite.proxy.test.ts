import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Vite login routing", () => {
  it("does not proxy /login to the Worker so refresh keeps the Vue login page", () => {
    const source = readFileSync(new URL("./vite.config.ts", import.meta.url), "utf8");
    expect(source).toContain('"/api"');
    expect(source).not.toMatch(/["']\/login["']\s*:/);
  });
});
