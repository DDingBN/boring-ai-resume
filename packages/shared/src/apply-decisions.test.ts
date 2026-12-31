import { describe, expect, it } from "vitest";
import { applyDecisions, type Decision, type Resume, type Suggestion } from "@boring-ai-resume/shared";
import {
  SUMMARY_TARGET_ID,
  accepted,
  cloneResume,
  deepFreeze,
  edited,
  fictionalResume,
  findBullet,
  findProject,
  pending,
  projectIds,
  rejected,
  suggestion,
} from "./apply-decisions.fixture";

function apply(
  base: Resume,
  suggestions: Suggestion[],
  decisions: Record<string, Decision>,
): Resume {
  return applyDecisions(base, suggestions, decisions);
}

describe("T013 applyDecisions / A06", () => {
  it("keeps original text when suggestions stay pending or are rejected", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-pending", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "独立负责订单模块从零到一",
      }),
      suggestion("s-rejected", {
        op: "rewrite",
        targetId: "skill-vue",
        after: "精通 Vue3 与底层渲染",
      }),
    ];

    const pendingResult = apply(base, suggestions, {
      "s-pending": pending,
      "s-rejected": pending,
    });
    expect(pendingResult.summary).toBe("参与订单模块开发");
    expect(pendingResult.skills.find((row) => row.id === "skill-vue")?.text).toBe("Vue3");
    expect(pendingResult).toEqual(base);

    const rejectedResult = apply(base, suggestions, {
      "s-pending": rejected,
      "s-rejected": rejected,
    });
    expect(rejectedResult.summary).toBe("参与订单模块开发");
    expect(rejectedResult.skills.find((row) => row.id === "skill-vue")?.text).toBe("Vue3");
    expect(rejectedResult).toEqual(base);
  });

  it("treats a missing decision as pending and keeps the original text", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-missing", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "主导订单中台建设",
      }),
    ];

    const result = apply(base, suggestions, {});
    expect(result.summary).toBe("参与订单模块开发");
    expect(result).toEqual(base);
  });

  it("applies an accepted rewrite to summary, an existing skill, and an existing duty row", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-summary", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "参与订单模块开发，负责列表页接入",
      }),
      suggestion("s-skill", {
        op: "rewrite",
        targetId: "skill-vue",
        after: "Vue3 订单列表",
      }),
      suggestion("s-work", {
        op: "rewrite",
        targetId: "work-b1",
        after: "负责订单列表页面与筛选交互",
      }),
      suggestion("s-project-row", {
        op: "rewrite",
        targetId: "proj-kb-b1",
        after: "负责知识库页面信息架构",
      }),
    ];

    const result = apply(base, suggestions, {
      "s-summary": accepted,
      "s-skill": accepted,
      "s-work": accepted,
      "s-project-row": accepted,
    });

    expect(result.summary).toBe("参与订单模块开发，负责列表页接入");
    expect(result.skills.find((row) => row.id === "skill-vue")?.text).toBe("Vue3 订单列表");
    expect(result.skills.find((row) => row.id === "skill-ts")?.text).toBe("TypeScript");
    expect(findBullet(result, "work-b1")).toBe("负责订单列表页面与筛选交互");
    expect(findBullet(result, "proj-kb-b1")).toBe("负责知识库页面信息架构");
    expect(result.basics).toEqual(base.basics);
  });

  it("uses the edited change instead of the original suggestion", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-edit", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "独立负责订单模块开发",
      }),
    ];

    const result = apply(base, suggestions, {
      "s-edit": edited({
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "参与订单模块开发并完成列表接入",
      }),
    });

    expect(result.summary).toBe("参与订单模块开发并完成列表接入");
    expect(result.summary).not.toBe("独立负责订单模块开发");
    expect(result.summary).not.toBe(base.summary);
  });

  it("returns to the original text after a decision is reverted to pending", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-undo", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "参与订单模块开发，负责列表页接入",
      }),
    ];

    const acceptedResult = apply(base, suggestions, { "s-undo": accepted });
    expect(acceptedResult.summary).toBe("参与订单模块开发，负责列表页接入");

    const undone = apply(base, suggestions, { "s-undo": pending });
    expect(undone.summary).toBe("参与订单模块开发");
    expect(undone).toEqual(base);
  });

  it("replaces project content first, then applies the new project order", () => {
    const base = fictionalResume();
    const replacement = {
      id: "model-assigned-other-id",
      title: "订单中心（已确认贡献）",
      role: "前端",
      period: "2023.01-2023.06",
      bullets: [{ id: "proj-order-new-b1", text: "定位长列表渲染瓶颈并接入已有虚拟滚动组件" }],
    };
    const suggestions = [
      suggestion("s-order", {
        op: "orderProjects",
        ids: ["proj-kb", "proj-design", "proj-order"],
      }),
      suggestion("s-replace", {
        op: "replaceProject",
        targetId: "proj-order",
        project: replacement,
      }),
    ];

    const result = apply(base, suggestions, {
      "s-order": accepted,
      "s-replace": accepted,
    });

    expect(projectIds(result)).toEqual(["proj-kb", "proj-design", "proj-order"]);
    const replaced = findProject(result, "proj-order");
    expect(replaced.id).toBe("proj-order");
    expect(replaced.title).toBe("订单中心（已确认贡献）");
    expect(replaced.bullets.map((row) => row.text)).toEqual([
      "定位长列表渲染瓶颈并接入已有虚拟滚动组件",
    ]);
    expect(findProject(result, "proj-kb").title).toBe("知识库页面");
    expect(result.projects).toHaveLength(3);
  });

  it("keeps the whole-project replacement and drops a conflicting rewrite of its inner row", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-row", {
        op: "rewrite",
        targetId: "proj-order-b1",
        after: "独立研发订单模块",
      }),
      suggestion("s-replace", {
        op: "replaceProject",
        targetId: "proj-order",
        project: {
          id: "proj-order",
          title: "订单中心",
          bullets: [{ id: "proj-order-new-b1", text: "参与订单模块开发并完成列表接入" }],
        },
      }),
    ];

    const result = apply(base, suggestions, {
      "s-row": accepted,
      "s-replace": accepted,
    });

    const replaced = findProject(result, "proj-order");
    expect(replaced.bullets.map((row) => row.text)).toEqual(["参与订单模块开发并完成列表接入"]);
    expect(replaced.bullets.some((row) => row.text === "独立研发订单模块")).toBe(false);
    expect(findBullet(result, "proj-order-b1")).toBeUndefined();
    expect(findProject(result, "proj-kb").bullets[0]?.text).toBe("负责知识库页面");
  });

  it("runs on Object.freeze inputs and does not rewrite the input objects", () => {
    const base = deepFreeze(fictionalResume());
    const suggestions = deepFreeze([
      suggestion("s-freeze", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "参与订单模块开发，负责列表页接入",
      }),
    ]);
    const decisions = deepFreeze({ "s-freeze": accepted });
    const snapshot = {
      base: cloneResume(fictionalResume()),
      suggestions: structuredClone(suggestions),
      decisions: structuredClone(decisions),
    };

    const result = apply(base, suggestions, decisions);

    expect(result.summary).toBe("参与订单模块开发，负责列表页接入");
    expect(base).toEqual(snapshot.base);
    expect(suggestions).toEqual(snapshot.suggestions);
    expect(decisions).toEqual(snapshot.decisions);
    expect(result).not.toBe(base);
    expect(base.summary).toBe("参与订单模块开发");
  });

  it("returns a resume equal to the master when no suggestion is adopted", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-a", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "主导订单模块",
      }),
      suggestion("s-b", {
        op: "replaceProject",
        targetId: "proj-kb",
        project: {
          id: "proj-kb",
          title: "被替换的知识库",
          bullets: [{ id: "x", text: "不应出现" }],
        },
      }),
      suggestion("s-c", {
        op: "orderProjects",
        ids: ["proj-design", "proj-kb", "proj-order"],
      }),
    ];

    const noneDecided = apply(base, suggestions, {
      "s-a": pending,
      "s-b": rejected,
      "s-c": pending,
    });
    expect(noneDecided).toEqual(base);

    const empty = apply(base, [], {});
    expect(empty).toEqual(base);
  });

  it("does not change basics when a rewrite tries to alter name or phone", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-name", {
        op: "rewrite",
        targetId: "name",
        after: "伪造姓名",
      }),
      suggestion("s-phone", {
        op: "rewrite",
        targetId: "phone",
        after: "13900000000",
      }),
      suggestion("s-email", {
        op: "rewrite",
        targetId: "email",
        after: "attacker@example.test",
      }),
      suggestion("s-company", {
        op: "rewrite",
        targetId: "work-1",
        after: "另一家公司",
      }),
      suggestion("s-period", {
        op: "rewrite",
        targetId: "work-1-period",
        after: "2010.01-2011.01",
      }),
    ];

    const result = apply(base, suggestions, {
      "s-name": accepted,
      "s-phone": accepted,
      "s-email": accepted,
      "s-company": accepted,
      "s-period": accepted,
    });

    expect(result.basics).toEqual({
      name: "林示例",
      phone: "13800000000",
      email: "lin@example.test",
      city: "上海",
      links: ["https://example.test/lin"],
    });
    expect(result.basics.name).toBe(base.basics.name);
    expect(result.basics.phone).toBe(base.basics.phone);
    expect(result.work[0]?.title).toBe("示例科技");
    expect(result.work[0]?.period).toBe("2022.07-2024.06");
    expect(result.summary).toBe("参与订单模块开发");
  });

  it("matches preview to mixed accept, reject, edit, and undo without changing the master", () => {
    const base = fictionalResume();
    const masterSnapshot = cloneResume(base);
    const suggestions = [
      suggestion("s-accept", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "参与订单模块开发，负责列表页接入",
      }),
      suggestion("s-reject", {
        op: "rewrite",
        targetId: "skill-ts",
        after: "精通 TypeScript 编译器",
      }),
      suggestion("s-edit", {
        op: "rewrite",
        targetId: "work-b1",
        after: "独立负责订单列表",
      }),
    ];

    const reviewed = apply(base, suggestions, {
      "s-accept": accepted,
      "s-reject": rejected,
      "s-edit": edited({
        op: "rewrite",
        targetId: "work-b1",
        after: "负责订单列表页面，完成筛选交互",
      }),
    });

    expect(reviewed.summary).toBe("参与订单模块开发，负责列表页接入");
    expect(reviewed.skills.find((row) => row.id === "skill-ts")?.text).toBe("TypeScript");
    expect(findBullet(reviewed, "work-b1")).toBe("负责订单列表页面，完成筛选交互");
    expect(base).toEqual(masterSnapshot);

    const undone = apply(base, suggestions, {
      "s-accept": pending,
      "s-reject": rejected,
      "s-edit": pending,
    });
    expect(undone).toEqual(masterSnapshot);
    expect(base).toEqual(masterSnapshot);
  });

  it("ignores an edited change that leaves the suggestion original target", () => {
    const base = fictionalResume();
    const suggestions = [
      suggestion("s-edit-target", {
        op: "rewrite",
        targetId: SUMMARY_TARGET_ID,
        after: "参与订单模块开发，负责列表页接入",
      }),
    ];

    const result = apply(base, suggestions, {
      "s-edit-target": edited({
        op: "rewrite",
        targetId: "skill-vue",
        after: "不应改到技能行",
      }),
    });

    expect(result.summary).toBe("参与订单模块开发");
    expect(result.skills.find((row) => row.id === "skill-vue")?.text).toBe("Vue3");
  });
});
