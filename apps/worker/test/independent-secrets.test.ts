import { describe, expect, it } from "vitest";

const rawModules = import.meta.glob(
  [
    "../../web/src/**/*.{ts,vue,css,html,js}",
    "../../web/index.html",
    "../../web/dist/**/*.{js,css,html,map}",
    "../../extension/src/**/*.{ts,vue,js,json}",
    "../../extension/wxt.config.ts",
    "../../extension/.output/**/*.{js,css,html,json,map}",
    "../../extension/dist/**/*.{js,css,html,json,map}",
  ],
  { eager: true, query: "?raw", import: "default" },
) as Record<string, string>;

const forbiddenNeedles = [
  "DEEPSEEK_API_KEY",
  "NOTION_TOKEN",
  "LOCAL_AUTH_SECRET",
  "ACCESS_CLIENT_SECRET",
  "CF_ACCESS_CLIENT_SECRET",
  "BEGIN PRIVATE KEY",
  "BEGIN RSA PRIVATE KEY",
  "BEGIN OPENSSH PRIVATE KEY",
];

const assignedSecret = [
  /DEEPSEEK_API_KEY\s*[:=]\s*['"][^'"]+['"]/i,
  /NOTION_TOKEN\s*[:=]\s*['"][^'"]+['"]/i,
  /LOCAL_AUTH_SECRET\s*[:=]\s*['"][^'"]+['"]/i,
  /Authorization:\s*Bearer\s+[A-Za-z0-9._\-]+/i,
  /sk-[A-Za-z0-9]{10,}/,
  /secret_[A-Za-z0-9]{10,}/,
];

describe("T003 / A11 frontend and extension contain no server secrets", () => {
  it("scans web and extension sources for server secret names and values", () => {
    const entries = Object.entries(rawModules);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.some(([file]) => file.includes("/web/src/"))).toBe(true);
    expect(entries.some(([file]) => file.includes("/extension/src/"))).toBe(true);

    const hits: string[] = [];
    for (const [file, text] of entries) {
      for (const needle of forbiddenNeedles) {
        if (text.includes(needle)) {
          hits.push(`${file} contains ${needle}`);
        }
      }
      for (const pattern of assignedSecret) {
        if (pattern.test(text)) {
          hits.push(`${file} matches ${pattern}`);
        }
      }
    }

    expect(hits).toEqual([]);
  });

  it("keeps browser API helper free of server secret names", () => {
    const apiEntry = Object.entries(rawModules).find(([file]) => file.endsWith("/web/src/api.ts"));
    expect(apiEntry).toBeDefined();
    const text = apiEntry?.[1] ?? "";
    expect(text).not.toContain("DEEPSEEK_API_KEY");
    expect(text).not.toContain("NOTION_TOKEN");
    expect(text).not.toContain("LOCAL_AUTH_SECRET");
  });
});
