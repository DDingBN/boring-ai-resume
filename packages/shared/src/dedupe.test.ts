import { describe, expect, it } from "vitest";
import { computeDedupeKey } from "./dedupe";
import { jobCreateSchema } from "./job";
import { profileWriteSchema } from "./profile";

describe("computeDedupeKey", () => {
  it("uses the same BOSS job id even when tracking params differ", () => {
    const first = computeDedupeKey({
      source: "boss",
      sourceUrl:
        "https://www.zhipin.com/job_detail/abc123XYZ.html?lid=track-1&utm_source=share",
    });
    const second = computeDedupeKey({
      sourceUrl: "https://www.zhipin.com/job_detail/abc123XYZ.html?ka=search_list",
    });
    expect(first).toBe("boss:id:abc123XYZ");
    expect(second).toBe(first);
  });

  it("prefers an explicit reliable job id", () => {
    expect(
      computeDedupeKey({
        source: "manual-board",
        sourceJobId: "job-42",
        sourceUrl: "https://example.test/jobs/other",
      }),
    ).toBe("manual-board:id:job-42");
  });

  it("does not treat a recruiting list page as one job", () => {
    expect(
      computeDedupeKey({
        sourceUrl: "https://www.zhipin.com/web/geek/job?query=vue",
      }),
    ).toBeNull();
  });

  it("does not invent a key from company and title alone", () => {
    expect(computeDedupeKey({ source: "manual" })).toBeNull();
    expect(computeDedupeKey({})).toBeNull();
  });
});

describe("input validation", () => {
  it("rejects a job without JD text", () => {
    const result = jobCreateSchema.safeParse({
      company: "示例科技",
      title: "Vue 前端",
      jdText: "   ",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a fictional manual job", () => {
    const result = jobCreateSchema.safeParse({
      company: "示例科技",
      title: "Vue 前端",
      jdText: "负责 Vue3 页面开发，了解 SSE。",
    });
    expect(result.success).toBe(true);
  });

  it("allows an empty source URL and accepts http(s) links", () => {
    expect(
      jobCreateSchema.safeParse({
        company: "示例科技",
        title: "Vue 前端",
        jdText: "负责 Vue3 页面开发，了解 SSE。",
        sourceUrl: "   ",
      }).success,
    ).toBe(true);
    expect(
      jobCreateSchema.safeParse({
        company: "示例科技",
        title: "Vue 前端",
        jdText: "负责 Vue3 页面开发，了解 SSE。",
        sourceUrl: "https://www.zhipin.com/job_detail/demoVue001.html",
      }).success,
    ).toBe(true);
  });

  it("rejects source URLs that are not http or https", () => {
    for (const sourceUrl of ["not-a-url", "javascript:alert(1)", "ftp://example.test/job"]) {
      const result = jobCreateSchema.safeParse({
        company: "示例科技",
        title: "Vue 前端",
        jdText: "负责 Vue3 页面开发，了解 SSE。",
        sourceUrl,
      });
      expect(result.success, sourceUrl).toBe(false);
    }
  });

  it("rejects a profile write without revision", () => {
    const result = profileWriteSchema.safeParse({
      basics: { name: "测试用户" },
      education: [],
      work: [],
    });
    expect(result.success).toBe(false);
  });
});
