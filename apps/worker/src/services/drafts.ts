import {
  applyDecisions,
  decisionSchema,
  draftPatchSchema,
  draftRecordSchema,
  formatValidationMessage,
  jobTailorSchema,
  resumeSchema,
  storedSuggestionSchema,
  validateTailorSuggestions,
  type Decision,
  type DraftRecord,
  type Resume,
  type StoredSuggestion,
  type TailorSource,
} from "@boring-ai-resume/shared";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { drafts } from "../db/schema";
import type { DeepSeekClient } from "../deepseek/client";
import { nowIso } from "../http";
import { recordModelCall } from "../model-calls";
import { getJob } from "./jobs";
import { getProfile } from "./profile";
import { listProjects } from "./projects";
import { getResume } from "./resumes";

function allowedTargetIds(resume: Resume): string[] {
  const ids = ["summary"];
  for (const skill of resume.skills) ids.push(skill.id);
  for (const section of [...resume.education, ...resume.work, ...resume.projects]) {
    for (const bullet of section.bullets) ids.push(bullet.id);
  }
  return ids;
}

function careerResume(resume: Resume): Resume {
  return {
    ...resume,
    basics: {
      name: resume.basics.name,
      city: resume.basics.city,
      links: resume.basics.links,
    },
  };
}

function toDraft(row: typeof drafts.$inferSelect): DraftRecord {
  const base = resumeSchema.parse(JSON.parse(row.baseJson));
  const suggestions = storedSuggestionSchema.array().parse(JSON.parse(row.suggestionsJson));
  const decisions = decisionSchema
    ? (JSON.parse(row.decisionsJson) as Record<string, Decision>)
    : {};
  const preview = applyDecisions(base, suggestions, decisions);
  const notices: string[] = [];
  const active = suggestions.filter((item) => {
    const state = decisions[item.id]?.state;
    return state === "accepted" || state === "edited";
  });
  for (const replacement of active) {
    if (replacement.change.op !== "replaceProject") continue;
    const slotId = replacement.change.targetId;
    const slot = base.projects.find((project) => project.id === slotId);
    const innerIds = new Set(slot?.bullets.map((bullet) => bullet.id) ?? []);
    const conflicted = active.some((item) => {
      if (item.change.op !== "rewrite") return false;
      return innerIds.has(item.change.targetId) || item.change.targetId === slotId;
    });
    if (conflicted) {
      notices.push("同一项目既有整项替换又有内部行改写，已保留整项替换。");
    }
  }
  return draftRecordSchema.parse({
    id: row.id,
    jobId: row.jobId,
    baseResumeId: row.baseResumeId,
    base,
    jdRevision: row.jdRevision,
    suggestions,
    decisions,
    preview,
    notices,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export async function getDraft(db: D1Database, jobId: string): Promise<DraftRecord | null> {
  const orm = drizzle(db);
  const row = await orm.select().from(drafts).where(eq(drafts.jobId, jobId)).get();
  return row ? toDraft(row) : null;
}

export async function tailorJob(
  db: D1Database,
  client: DeepSeekClient,
  jobId: string,
  input: unknown,
): Promise<
  | { ok: true; draft: DraftRecord }
  | { ok: false; status: 400 | 404 | 409 | 422 | 429 | 502 | 504; code: string; message: string }
> {
  const parsed = jobTailorSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      message: formatValidationMessage(parsed.error, "请选择母版后再开始定制"),
    };
  }

  const job = await getJob(db, jobId);
  if (!job) {
    return { ok: false, status: 404, code: "not_found", message: "岗位不存在" };
  }
  if (!job.analysis || job.analysisRevision !== job.jdRevision || job.analysisStale) {
    return { ok: false, status: 409, code: "analysis_required", message: "请先完成当前 JD 的分析，再开始定制" };
  }
  if (parsed.data.jdRevision !== job.jdRevision) {
    return { ok: false, status: 409, code: "jd_revision_mismatch", message: "JD 已更新，请重新分析后再定制" };
  }

  const resume = await getResume(db, parsed.data.resumeId);
  if (!resume) {
    return { ok: false, status: 404, code: "not_found", message: "母版不存在" };
  }
  if (resume.revision !== parsed.data.resumeRevision) {
    return { ok: false, status: 409, code: "conflict", message: "母版已被更新，请重新选择后再定制" };
  }

  const existing = await getDraft(db, jobId);
  const startedRevision = existing?.revision ?? null;
  if (existing && parsed.data.confirmReplace !== true) {
    return { ok: false, status: 409, code: "draft_exists", message: "已有未完成的定制稿。重新定制前请确认是否替换。" };
  }
  if (existing && parsed.data.draftRevision && parsed.data.draftRevision !== existing.revision) {
    return { ok: false, status: 409, code: "conflict", message: "草稿已被更新，请刷新后重试" };
  }

  const projects = (await listProjects(db)).filter((item) => item.enabled);
  const profile = await getProfile(db);
  const workText = profile.work
    .map((item) => `${item.company} ${item.title ?? ""} ${item.period ?? ""}\n${item.responsibilities ?? ""}\n${item.notes ?? ""}`)
    .join("\n")
    .trim();
  const sources: TailorSource[] = [
    {
      sourceId: "resume:master",
      name: resume.name,
      revision: resume.revision,
      text: [
        resume.body.summary,
        ...resume.body.skills.map((item) => item.text),
        ...resume.body.work.flatMap((item) => item.bullets.map((bullet) => bullet.text)),
        ...resume.body.projects.flatMap((item) => [item.title, ...item.bullets.map((bullet) => bullet.text)]),
      ].join("\n"),
    },
    ...projects.map((item) => ({
      sourceId: `project:${item.id}`,
      name: item.name,
      revision: item.revision,
      text: item.markdown,
    })),
  ];
  if (workText) {
    sources.push({
      sourceId: "profile:work",
      name: "工作经历",
      revision: profile.revision,
      text: workText,
    });
  }

  const modelInput = {
    task: "tailor" as const,
    jdText: job.jdText,
    resume: careerResume(resume.body),
    workText,
    projects: projects.map((item) => ({ id: item.id, name: item.name, markdown: item.markdown })),
  };
  recordModelCall(modelInput);
  const result = await client.tailorResume({
    jdText: job.jdText,
    resume: careerResume(resume.body),
    projects: modelInput.projects,
    workText,
  });
  if (!result.ok) {
    return result;
  }

  const latest = await getDraft(db, jobId);
  if ((latest?.revision ?? null) !== startedRevision) {
    return { ok: false, status: 409, code: "conflict", message: "定制期间草稿已被更新，已保留你刚才的手改" };
  }

  const checked = validateTailorSuggestions({
    resume: resume.body,
    sources,
    allowedTargetIds: allowedTargetIds(resume.body),
    projectSlotIds: resume.body.projects.map((item) => item.id),
    rawSuggestions: result.data.suggestions,
  });
  if (checked.kind === "all_invalid") {
    return { ok: false, status: 422, code: "suggestions_invalid", message: "生成结果未通过检查，已保留原来的草稿" };
  }

  const decisions: Record<string, Decision> = {};
  for (const suggestion of checked.suggestions) {
    decisions[suggestion.id] = { state: "pending" };
  }

  const timestamp = nowIso();
  const orm = drizzle(db);
  if (existing) {
    await orm
      .update(drafts)
      .set({
        baseResumeId: resume.id,
        baseJson: JSON.stringify(resume.body),
        jdRevision: job.jdRevision,
        suggestionsJson: JSON.stringify(checked.suggestions),
        decisionsJson: JSON.stringify(decisions),
        revision: existing.revision + 1,
        updatedAt: timestamp,
      })
      .where(and(eq(drafts.jobId, jobId), eq(drafts.revision, existing.revision)));
    const rewritten = await getDraft(db, jobId);
    if (!rewritten || rewritten.revision !== existing.revision + 1) {
      return { ok: false, status: 409, code: "conflict", message: "定制期间草稿已被更新，已保留你刚才的手改" };
    }
  } else {
    await orm.insert(drafts).values({
      id: crypto.randomUUID(),
      jobId,
      baseResumeId: resume.id,
      baseJson: JSON.stringify(resume.body),
      jdRevision: job.jdRevision,
      suggestionsJson: JSON.stringify(checked.suggestions),
      decisionsJson: JSON.stringify(decisions),
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }

  const saved = await getDraft(db, jobId);
  return { ok: true, draft: saved! };
}

export async function patchDraft(
  db: D1Database,
  jobId: string,
  input: unknown,
): Promise<
  | { ok: true; draft: DraftRecord }
  | { ok: false; status: 400 | 404 | 409; code: string; message: string }
> {
  const parsed = draftPatchSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "invalid_input", message: "审核决定格式不正确" };
  }
  const existing = await getDraft(db, jobId);
  if (!existing) {
    return { ok: false, status: 404, code: "not_found", message: "还没有定制草稿" };
  }
  if (existing.revision !== parsed.data.revision) {
    return { ok: false, status: 409, code: "conflict", message: "草稿已被更新，请刷新后重试" };
  }

  const allowed = new Set(existing.suggestions.map((item) => item.id));
  for (const id of Object.keys(parsed.data.decisions)) {
    if (!allowed.has(id)) {
      return { ok: false, status: 400, code: "invalid_input", message: "审核决定对应的建议不存在" };
    }
  }

  const orm = drizzle(db);
  const updated = await orm
    .update(drafts)
    .set({
      decisionsJson: JSON.stringify(parsed.data.decisions),
      revision: existing.revision + 1,
      updatedAt: nowIso(),
    })
    .where(and(eq(drafts.jobId, jobId), eq(drafts.revision, existing.revision)))
    .returning();
  if (updated.length === 0) {
    return { ok: false, status: 409, code: "conflict", message: "草稿已被更新，请刷新后重试" };
  }
  const draft = await getDraft(db, jobId);
  return { ok: true, draft: draft! };
}
