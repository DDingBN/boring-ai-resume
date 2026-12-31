import { describe, expect, it } from "vitest";
import { diffParts } from "./diff-parts";

function joined(parts: ReturnType<typeof diffParts>, types: Array<"same" | "add" | "del">) {
  return parts.filter((part) => types.includes(part.type)).map((part) => part.text).join("");
}

describe("diffParts", () => {
  it("renders a full rewrite once and reconstructs both sides", () => {
    const before = "参与订单模块开发";
    const after = "定位长列表瓶颈并接入已有虚拟滚动组件";
    const parts = diffParts(before, after);
    const rendered = parts.map((part) => part.text).join("");

    expect(rendered).toBe(`${before}${after}`);
    expect(rendered.includes(`${before}${after}${before}`)).toBe(false);
    expect(joined(parts, ["same", "del"])).toBe(before);
    expect(joined(parts, ["same", "add"])).toBe(after);
  });

  it("keeps shared wording and only marks the changed span", () => {
    const parts = diffParts("负责订单列表页面", "负责虚拟列表页面");
    expect(parts.map((part) => part.text).join("")).toBe("负责订单虚拟列表页面");
    expect(joined(parts, ["same", "del"])).toBe("负责订单列表页面");
    expect(joined(parts, ["same", "add"])).toBe("负责虚拟列表页面");
  });
});
