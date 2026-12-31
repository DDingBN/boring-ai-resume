import { describe, expect, it } from "vitest";
import { classifyExtractedText, isAppResumeJson, MAX_IMPORT_BYTES, MAX_PROJECT_MD_BYTES } from "./import-text";
import { resumeSchema } from "./resume";

describe("T007 import classification", () => {
  it("treats blank or whitespace-only extraction as empty", () => {
    expect(classifyExtractedText("   \n\t  ")).toEqual({ ok: false, reason: "empty" });
  });

  it("treats very short garbled extraction as a scanned document", () => {
    expect(classifyExtractedText("\u0000\u0001\u0002")).toEqual({ ok: false, reason: "scanned" });
  });

  it("accepts readable resume text", () => {
    const result = classifyExtractedText("张三\n示例科技 前端\n负责订单列表");
    expect(result.ok).toBe(true);
  });

  it("recognizes this app's resume JSON and rejects unrelated JSON", () => {
    const resume = resumeSchema.parse({
      schemaVersion: 1,
      basics: { name: "张三" },
      summary: "参与订单模块开发",
      skills: [],
      education: [],
      work: [],
      projects: [],
      pageTarget: 1,
    });
    expect(isAppResumeJson(JSON.stringify(resume))).toBe(true);
    expect(isAppResumeJson(JSON.stringify({ hello: "world" }))).toBe(false);
    expect(isAppResumeJson("not json")).toBe(false);
  });

  it("keeps the documented size limits", () => {
    expect(MAX_IMPORT_BYTES).toBe(10 * 1024 * 1024);
    expect(MAX_PROJECT_MD_BYTES).toBe(128 * 1024);
  });
});
