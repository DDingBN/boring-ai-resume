import { describe, expect, it } from "vitest";
import { findResumePlaceholders } from "./placeholders";
import type { Resume } from "./resume";

const base: Resume = {
  schemaVersion: 1,
  basics: { name: "张三" },
  summary: "参与订单模块开发",
  skills: [{ id: "s1", text: "Vue3" }],
  education: [],
  work: [],
  projects: [
    {
      id: "p1",
      title: "订单列表",
      bullets: [{ id: "b1", text: "性能提升 [提升 X%]" }],
    },
  ],
  pageTarget: 2,
};

describe("T010 placeholders", () => {
  it("finds leftover quantitative placeholders and empty fill-in marks", () => {
    const hits = findResumePlaceholders(base);
    expect(hits.some((item) => item.text.includes("[提升 X%]"))).toBe(true);
    expect(hits[0]?.targetId).toBe("b1");
  });

  it("returns an empty list when the resume has no placeholders", () => {
    const clean = {
      ...base,
      projects: [{ id: "p1", title: "订单列表", bullets: [{ id: "b1", text: "接入已有虚拟滚动组件" }] }],
    };
    expect(findResumePlaceholders(clean)).toEqual([]);
  });

  it("treats 待补充 and a standalone TODO as unfinished placeholders", () => {
    const hits = findResumePlaceholders({
      ...base,
      summary: "成果 [待补充] TODO",
      projects: [{ id: "p1", title: "订单列表", bullets: [{ id: "b1", text: "接入已有虚拟滚动组件" }] }],
    });
    expect(hits.some((item) => item.text.includes("待补充"))).toBe(true);
    expect(hits.some((item) => /\bTODO\b/i.test(item.text))).toBe(true);
  });

  it("does not treat TODO as a placeholder when it is only part of another word", () => {
    const hits = findResumePlaceholders({
      ...base,
      summary: "负责 mastodon 接入",
      projects: [{ id: "p1", title: "订单列表", bullets: [{ id: "b1", text: "接入已有虚拟滚动组件" }] }],
    });
    expect(hits).toEqual([]);
  });
});

