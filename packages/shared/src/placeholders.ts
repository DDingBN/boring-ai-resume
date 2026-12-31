import type { Resume } from "./resume";

export type PlaceholderHit = {
  targetId: string;
  field: string;
  text: string;
};

const PLACEHOLDER_RE = /\[(?:提升\s*)?X%\]|\[待填写\]|待填写|\[待补充\]|待补充|提升\s*X%|TODO_METRIC|\bTODO\b/i;

function collect(targetId: string, field: string, text: string | undefined, hits: PlaceholderHit[]) {
  if (text && PLACEHOLDER_RE.test(text)) {
    hits.push({ targetId, field, text });
  }
}

/** 打印前找出还没替换的量化占位符，方便定位并阻止直接导出。 */
export function findResumePlaceholders(resume: Resume): PlaceholderHit[] {
  const hits: PlaceholderHit[] = [];
  collect("summary", "summary", resume.summary, hits);
  collect("targetRole", "targetRole", resume.targetRole, hits);
  for (const skill of resume.skills) collect(skill.id, "skill", skill.text, hits);
  for (const section of [...resume.education, ...resume.work, ...resume.projects]) {
    collect(section.id, "title", section.title, hits);
    collect(section.id, "role", section.role, hits);
    for (const bullet of section.bullets) collect(bullet.id, "bullet", bullet.text, hits);
  }
  return hits;
}
