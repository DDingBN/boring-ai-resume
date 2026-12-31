import { describe, expect, it } from "vitest";
import { validateTailorSuggestions } from "./validate-suggestions";
import {
  SOURCE_CONFIRMED,
  TARGET_ORDER_BULLET,
  rewriteSuggestion,
  suggestionCheck,
} from "./validate-suggestions.fixture";

describe("M3 review regressions for suggestion checks", () => {
  it("rejects a true but unrelated quote that does not support the rewrite", () => {
    const result = validateTailorSuggestions(
      suggestionCheck([
        rewriteSuggestion({
          targetId: TARGET_ORDER_BULLET,
          after: "负责知识库页面开发",
          reason: "使用真实摘录但与改写无关",
          sourceId: SOURCE_CONFIRMED,
          quote: "无性能数字",
        }),
      ]),
    );
    expect(result.kind).toBe("all_invalid");
    expect(result.suggestions).toEqual([]);
  });

  it("rejects a quote that only repeats the original sentence and does not support the new wording", () => {
    const result = validateTailorSuggestions(
      suggestionCheck([
        rewriteSuggestion({
          targetId: TARGET_ORDER_BULLET,
          after: "负责知识库页面开发",
          reason: "引用改写前原句",
          sourceId: "resume-master",
          quote: "参与订单模块开发",
        }),
      ]),
    );
    expect(result.kind).toBe("all_invalid");
    expect(result.suggestions).toEqual([]);
  });

  it("accepts an orderProjects suggestion that cites confirmed project work", () => {
    const result = validateTailorSuggestions(
      suggestionCheck([
        {
          change: { op: "orderProjects", ids: ["proj-design", "proj-order"] },
          reason: "按已确认项目贡献调整顺序",
          evidence: [{ sourceId: SOURCE_CONFIRMED, quote: "本人定位长列表瓶颈并接入团队封装的虚拟滚动组件" }],
        },
      ]),
    );
    expect(result.kind).toBe("ok");
    expect(result.suggestions).toHaveLength(1);
  });

  it("rejects replaceProject that rewrites the original employment period", () => {
    const result = validateTailorSuggestions(
      suggestionCheck([
        {
          change: {
            op: "replaceProject",
            targetId: "proj-order",
            project: {
              id: "proj-order",
              title: "订单列表",
              period: "2010.01-2011.01",
              bullets: [{ id: "n1", text: "定位长列表瓶颈并接入已有虚拟滚动组件" }],
            },
          },
          reason: "替换项目并改任职时间",
          evidence: [{ sourceId: SOURCE_CONFIRMED, quote: "本人定位长列表瓶颈并接入团队封装的虚拟滚动组件" }],
        },
      ]),
    );
    expect(result.kind).toBe("all_invalid");
  });
});
