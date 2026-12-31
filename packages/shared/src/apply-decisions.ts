import type { Resume } from "./resume";
import type { Change, Decision, Suggestion } from "./review";

const SUMMARY_TARGET_ID = "summary";

function cloneResume(base: Resume): Resume {
  // 页面里的草稿是 Vue 代理对象，structuredClone 克隆不了，改走 JSON 往返。
  return JSON.parse(JSON.stringify(base)) as Resume;
}

function rewriteTargets(resume: Resume): Set<string> {
  const ids = new Set<string>([SUMMARY_TARGET_ID]);
  for (const skill of resume.skills) ids.add(skill.id);
  for (const section of [...resume.education, ...resume.work, ...resume.projects]) {
    for (const bullet of section.bullets) ids.add(bullet.id);
  }
  return ids;
}

function projectBulletIds(resume: Resume, projectId: string): Set<string> {
  const project = resume.projects.find((item) => item.id === projectId);
  return new Set(project?.bullets.map((bullet) => bullet.id) ?? []);
}

function sameTarget(original: Change, edited: Change): boolean {
  if (original.op !== edited.op) return false;
  if (original.op === "rewrite" && edited.op === "rewrite") return original.targetId === edited.targetId;
  if (original.op === "replaceProject" && edited.op === "replaceProject") {
    return original.targetId === edited.targetId;
  }
  return original.op === "orderProjects" && edited.op === "orderProjects";
}

function effectiveChange(suggestion: Suggestion, decision: Decision | undefined): Change | null {
  if (!decision || decision.state === "pending" || decision.state === "rejected") {
    return null;
  }
  if (decision.state === "accepted") {
    return suggestion.change;
  }
  // 手改只能落在这条建议原来的目标上，改到别处就当没采纳。
  return sameTarget(suggestion.change, decision.change) ? decision.change : null;
}

function applyRewrite(resume: Resume, targetId: string, after: string, allowed: Set<string>) {
  if (!allowed.has(targetId)) return;
  if (targetId === SUMMARY_TARGET_ID) {
    resume.summary = after;
    return;
  }
  const skill = resume.skills.find((item) => item.id === targetId);
  if (skill) {
    skill.text = after;
    return;
  }
  for (const section of [...resume.education, ...resume.work, ...resume.projects]) {
    const bullet = section.bullets.find((item) => item.id === targetId);
    if (bullet) {
      bullet.text = after;
      return;
    }
  }
}

function isPermutation(ids: string[], slotIds: string[]): boolean {
  if (ids.length !== slotIds.length) return false;
  const expected = new Set(slotIds);
  const seen = new Set<string>();
  for (const id of ids) {
    if (!expected.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return seen.size === expected.size;
}

/**
 * 按审核决定从母版副本算出预览。
 * 待处理和拒绝保持原文；采纳和手改才生效。先改内容，再排项目顺序。
 */
export function applyDecisions(
  base: Resume,
  suggestions: Suggestion[],
  decisions: Record<string, Decision>,
): Resume {
  const next = cloneResume(base);
  const allowed = rewriteTargets(base);
  const chosen: Array<{ suggestion: Suggestion; change: Change }> = [];

  for (const suggestion of suggestions) {
    const change = effectiveChange(suggestion, decisions[suggestion.id]);
    if (change) chosen.push({ suggestion, change });
  }

  const replacedSlots = new Set(
    chosen.flatMap((item) => (item.change.op === "replaceProject" ? [item.change.targetId] : [])),
  );
  const replacedBullets = new Set<string>();
  for (const slotId of replacedSlots) {
    for (const bulletId of projectBulletIds(base, slotId)) {
      replacedBullets.add(bulletId);
    }
  }

  // 先处理改写和整项替换。同一项目既替换又改内部行时，保留整项替换。
  for (const item of chosen) {
    if (item.change.op !== "rewrite") continue;
    if (replacedBullets.has(item.change.targetId) || replacedSlots.has(item.change.targetId)) continue;
    applyRewrite(next, item.change.targetId, item.change.after, allowed);
  }

  for (const item of chosen) {
    if (item.change.op !== "replaceProject") continue;
    const targetId = item.change.targetId;
    const replacement = item.change.project;
    const index = next.projects.findIndex((project) => project.id === targetId);
    if (index < 0) continue;
    const original = next.projects[index]!;
    const cloned = JSON.parse(JSON.stringify(replacement)) as typeof replacement;
    next.projects[index] = {
      ...cloned,
      id: targetId,
      role: original.role,
      period: original.period,
      bullets: cloned.bullets.map((bullet, bulletIndex) => ({
        ...bullet,
        id: bullet.id || `${targetId}-new-${bulletIndex + 1}`,
      })),
    };
  }

  // 内容稳定后再排序，避免先换位置再替换时对错槽位。
  for (const item of chosen) {
    if (item.change.op !== "orderProjects") continue;
    const slotIds = next.projects.map((project) => project.id);
    if (!isPermutation(item.change.ids, slotIds)) continue;
    const byId = new Map(next.projects.map((project) => [project.id, project]));
    next.projects = item.change.ids.map((id) => byId.get(id)!);
  }

  return next;
}
