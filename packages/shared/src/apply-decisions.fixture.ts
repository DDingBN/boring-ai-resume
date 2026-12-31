import type { Resume } from "./resume";
import type { Change, Decision, Suggestion } from "./review";

/** 虚构母版：摘要沿用固定样例「参与订单模块开发」，不含真实简历。 */
export const SUMMARY_TARGET_ID = "summary";

export function fictionalResume(): Resume {
  return {
    schemaVersion: 1,
    basics: {
      name: "林示例",
      phone: "13800000000",
      email: "lin@example.test",
      city: "上海",
      links: ["https://example.test/lin"],
    },
    targetRole: "前端工程师",
    summary: "参与订单模块开发",
    skills: [
      { id: "skill-vue", text: "Vue3" },
      { id: "skill-ts", text: "TypeScript" },
    ],
    education: [
      {
        id: "edu-1",
        title: "示例大学",
        role: "计算机",
        period: "2018.09-2022.06",
        bullets: [{ id: "edu-b1", text: "主修软件工程" }],
      },
    ],
    work: [
      {
        id: "work-1",
        title: "示例科技",
        role: "前端开发",
        period: "2022.07-2024.06",
        bullets: [{ id: "work-b1", text: "负责订单列表页面" }],
      },
    ],
    projects: [
      {
        id: "proj-order",
        title: "订单中心",
        role: "前端",
        period: "2023.01-2023.06",
        bullets: [
          { id: "proj-order-b1", text: "参与订单模块开发" },
          { id: "proj-order-b2", text: "维护列表筛选" },
        ],
      },
      {
        id: "proj-kb",
        title: "知识库页面",
        bullets: [{ id: "proj-kb-b1", text: "负责知识库页面" }],
      },
      {
        id: "proj-design",
        title: "方案设计",
        bullets: [{ id: "proj-design-b1", text: "完成方案设计" }],
      },
    ],
    pageTarget: 2,
  };
}

export function suggestion(
  id: string,
  change: Change,
  reason = "对照已确认材料突出已有经历",
): Suggestion {
  return {
    id,
    change,
    reason,
    evidence: [{ sourceId: "proj-order", quote: "参与订单模块开发" }],
  };
}

export const pending: Decision = { state: "pending" };
export const accepted: Decision = { state: "accepted" };
export const rejected: Decision = { state: "rejected" };

export function edited(change: Change): Decision {
  return { state: "edited", change };
}

export function cloneResume(resume: Resume): Resume {
  return structuredClone(resume);
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value as object)) {
      deepFreeze(nested);
    }
  }
  return value;
}

export function projectIds(resume: Resume): string[] {
  return resume.projects.map((project: Resume["projects"][number]) => project.id);
}

export function findProject(resume: Resume, id: string) {
  const project = resume.projects.find((item) => item.id === id);
  if (!project) {
    throw new Error(`missing project slot ${id}`);
  }
  return project;
}

export function findBullet(resume: Resume, bulletId: string): string | undefined {
  for (const section of [...resume.work, ...resume.projects, ...resume.education]) {
    const row = section.bullets.find((item) => item.id === bulletId);
    if (row) return row.text;
  }
  return undefined;
}
