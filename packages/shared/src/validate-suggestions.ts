import { suggestionSchema } from "./resume";
import { storedSuggestionSchema, type StoredSuggestion } from "./review";
import type { SuggestionCheck, SuggestionCheckResult } from "./tailor";

const METRIC_RE = /\d+(?:\.\d+)?%|\d+\s*万|数万用户|用户规模/g;
const SCORE_RE = /打分|评分|匹配度|建议投递|追问|访谈|\d+\s*分/;
const UPGRADE_RE = /独立研发|主导团队|主导 SSE|从零到一/;
const LAUNCH_RE = /已上线|产生业务收益|服务数万/;
const FORBIDDEN_TARGET_RE = /^(name|phone|email|city|basics(\.|$))/;

function sourceMap(input: SuggestionCheck) {
  return new Map(input.sources.map((source) => [source.sourceId, source]));
}

function allSourceText(input: SuggestionCheck): string {
  return [input.resume.summary, ...input.sources.map((source) => source.text)].join("\n");
}

function changeText(change: StoredSuggestion["change"]): string {
  if (change.op === "rewrite") return change.after;
  if (change.op === "replaceProject") {
    return [change.project.title, change.project.role, ...change.project.bullets.map((item) => item.text)].join("\n");
  }
  return change.ids.join(",");
}

function inventedMetric(text: string, allowed: string): boolean {
  const found = text.match(METRIC_RE) ?? [];
  return found.some((metric) => !allowed.includes(metric));
}

function contentGrams(text: string): Set<string> {
  const grams = new Set<string>();
  const normalized = text.replace(/\s+/g, "");
  for (let index = 0; index < normalized.length - 1; index += 1) {
    grams.add(normalized.slice(index, index + 2));
  }
  return grams;
}

function quoteSupportsChange(quote: string, changeTextValue: string, originalText: string): boolean {
  const quoteGrams = contentGrams(quote);
  if (quoteGrams.size === 0) return changeTextValue.includes(quote) || originalText.includes(quote);
  const targetGrams = contentGrams(`${changeTextValue}\n${originalText}`);
  for (const gram of quoteGrams) {
    if (targetGrams.has(gram)) return true;
  }
  return false;
}

function originalTargetText(input: SuggestionCheck, change: StoredSuggestion["change"]): string {
  if (change.op === "rewrite") {
    if (change.targetId === "summary") return input.resume.summary;
    const skill = input.resume.skills.find((item) => item.id === change.targetId);
    if (skill) return skill.text;
    for (const section of [...input.resume.education, ...input.resume.work, ...input.resume.projects]) {
      const bullet = section.bullets.find((item) => item.id === change.targetId);
      if (bullet) return bullet.text;
    }
  }
  if (change.op === "replaceProject") {
    const targetId = change.targetId;
    const project = input.resume.projects.find((item) => item.id === targetId);
    return project ? [project.title, project.role, project.period, ...project.bullets.map((item) => item.text)].join("\n") : "";
  }
  return input.resume.projects.map((item) => item.title).join("\n");
}

function isPermutation(ids: string[], slotIds: string[]): boolean {
  if (ids.length !== slotIds.length) return false;
  const expected = new Set(slotIds);
  const seen = new Set<string>();
  for (const id of ids) {
    if (!expected.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

function rejectReason(raw: unknown, input: SuggestionCheck): string | null {
  const parsed = suggestionSchema.safeParse(raw);
  if (!parsed.success) return "建议结构无法使用";
  const suggestion = parsed.data;
  const sources = sourceMap(input);
  const allowedText = allSourceText(input);

  if (suggestion.evidence.length === 0) return "缺少事实来源";
  for (const item of suggestion.evidence) {
    if (item.sourceId === "jd" || item.sourceId.startsWith("jd:")) return "不能把 JD 当作经历依据";
    const source = sources.get(item.sourceId);
    if (!source) return "来源不在已确认材料中";
    if (!source.text.includes(item.quote)) return "摘录不是来源原文";
  }
  const originalText = originalTargetText(input, suggestion.change);
  if (!suggestion.evidence.some((item) => quoteSupportsChange(item.quote, changeText(suggestion.change), originalText))) {
    return "摘录与改写内容不相关";
  }

  const text = `${changeText(suggestion.change)}\n${suggestion.reason}`;
  if (SCORE_RE.test(text)) return "建议里出现了评分或追问";
  if (inventedMetric(changeText(suggestion.change), allowedText)) return "出现了材料中没有的数字";
  if (UPGRADE_RE.test(changeText(suggestion.change)) && !UPGRADE_RE.test(allowedText)) {
    return "职责被升级到材料没有的程度";
  }
  if (/SSE/.test(changeText(suggestion.change)) && /未参与 SSE/.test(allowedText) && !/本人.{0,12}SSE/.test(allowedText)) {
    return "不能根据 JD 补写未参与的 SSE 经历";
  }
  if (LAUNCH_RE.test(changeText(suggestion.change)) && /尚未上线|仅完成设计|完成方案设计/.test(allowedText)) {
    return "不能把设计中的事项写成已上线";
  }

  if (suggestion.change.op === "rewrite") {
    if (FORBIDDEN_TARGET_RE.test(suggestion.change.targetId)) {
      return "不能改写姓名或联系方式";
    }
    if (!input.allowedTargetIds.includes(suggestion.change.targetId)) {
      return "改写目标不在允许范围内";
    }
  }
  if (suggestion.change.op === "replaceProject") {
    const targetId = suggestion.change.targetId;
    const replacement = suggestion.change.project;
    if (!input.projectSlotIds.includes(targetId)) {
      return "替换目标不是现有项目";
    }
    const original = input.resume.projects.find((item) => item.id === targetId);
    if (replacement.period && replacement.period !== original?.period) {
      return "不能改写任职时间";
    }
    if (replacement.role && original?.role && replacement.role !== original.role) {
      return "不能改写任职角色";
    }
  }
  if (suggestion.change.op === "orderProjects") {
    if (!isPermutation(suggestion.change.ids, input.projectSlotIds)) {
      return "排序不是原项目的完整排列";
    }
  }
  return null;
}

/**
 * 核对模型建议是否引用了已确认材料。
 * 空列表是合法结果；全部无效要单独标出来，避免和“无需修改”混在一起。
 */
export function validateTailorSuggestions(input: SuggestionCheck): SuggestionCheckResult {
  if (input.rawSuggestions.length === 0) {
    return { kind: "empty", suggestions: [], dropped: [] };
  }

  const suggestions: StoredSuggestion[] = [];
  const dropped: Array<{ reason: string }> = [];
  const usedTargets = new Set<string>();

  for (const raw of input.rawSuggestions) {
    const reason = rejectReason(raw, input);
    if (reason) {
      dropped.push({ reason });
      continue;
    }
    const parsed = suggestionSchema.parse(raw);
    const stored = storedSuggestionSchema.parse({
      ...parsed,
      id: parsed.id ?? crypto.randomUUID(),
    });
    const targetKey =
      stored.change.op === "orderProjects" ? "orderProjects" : `${stored.change.op}:${stored.change.targetId}`;
    if (usedTargets.has(targetKey)) {
      dropped.push({ reason: "同一目标只能保留一条建议" });
      continue;
    }
    usedTargets.add(targetKey);
    suggestions.push(stored);
  }

  if (suggestions.length === 0) {
    return { kind: "all_invalid", suggestions: [], dropped };
  }
  return { kind: "ok", suggestions, dropped };
}
