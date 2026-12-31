import {
  formatValidationMessage,
  isAppResumeJson,
  resumeCreateSchema,
  resumeGenerateSchema,
  resumeParseSchema,
  resumePatchSchema,
  resumeRecordSchema,
  resumeSchema,
  splitResumeContacts,
  type Resume,
  type ResumeDraft,
  type ResumeRecord,
} from "@boring-ai-resume/shared";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { resumes } from "../db/schema";
import type { DeepSeekClient } from "../deepseek/client";
import { nowIso } from "../http";
import { recordModelCall } from "../model-calls";
import { getProfile } from "./profile";
import { listProjects } from "./projects";

function toRecord(row: typeof resumes.$inferSelect): ResumeRecord {
  return resumeRecordSchema.parse({
    id: row.id,
    name: row.name,
    body: resumeSchema.parse(JSON.parse(row.bodyJson)),
    isDefault: row.isDefault === 1,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export async function listResumes(db: D1Database): Promise<ResumeRecord[]> {
  const orm = drizzle(db);
  const rows = await orm.select().from(resumes).orderBy(desc(resumes.updatedAt));
  return rows.map(toRecord);
}

export async function getResume(db: D1Database, id: string): Promise<ResumeRecord | null> {
  const orm = drizzle(db);
  const row = await orm.select().from(resumes).where(eq(resumes.id, id)).get();
  return row ? toRecord(row) : null;
}

async function clearDefault(db: D1Database, exceptId?: string) {
  const orm = drizzle(db);
  const rows = await orm.select().from(resumes);
  for (const row of rows) {
    if (row.isDefault === 1 && row.id !== exceptId) {
      await orm.update(resumes).set({ isDefault: 0 }).where(eq(resumes.id, row.id));
    }
  }
}

export async function createResume(db: D1Database, input: unknown): Promise<
  | { ok: true; resume: ResumeRecord }
  | { ok: false; status: 400; code: string; message: string }
> {
  const parsed = resumeCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      message: formatValidationMessage(parsed.error, "请填写母版名称并确认简历内容"),
    };
  }
  const timestamp = nowIso();
  const id = crypto.randomUUID();
  const orm = drizzle(db);
  const existingDefault = await orm.select({ id: resumes.id }).from(resumes).where(eq(resumes.isDefault, 1)).get();
  // 空库第一份母版直接当默认，避免列表没有徽章、侧栏却拿它充数。
  const makeDefault = parsed.data.isDefault === true || !existingDefault;
  if (makeDefault) {
    await clearDefault(db);
  }
  await orm.insert(resumes).values({
    id,
    name: parsed.data.name,
    bodyJson: JSON.stringify(parsed.data.body),
    isDefault: makeDefault ? 1 : 0,
    revision: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  return { ok: true, resume: (await getResume(db, id))! };
}

export async function patchResume(db: D1Database, id: string, input: unknown): Promise<
  | { ok: true; resume: ResumeRecord }
  | { ok: false; status: 400 | 404 | 409; code: string; message: string }
> {
  const parsed = resumePatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      message: formatValidationMessage(parsed.error, "母版更新内容不正确"),
    };
  }
  const orm = drizzle(db);
  const existing = await orm.select().from(resumes).where(eq(resumes.id, id)).get();
  if (!existing) {
    return { ok: false, status: 404, code: "not_found", message: "母版不存在" };
  }
  if (existing.revision !== parsed.data.revision) {
    return { ok: false, status: 409, code: "conflict", message: "母版已被更新，请刷新后重试" };
  }
  if (parsed.data.isDefault) {
    await clearDefault(db, id);
  }
  const updated = await orm
    .update(resumes)
    .set({
      name: parsed.data.name ?? existing.name,
      bodyJson: parsed.data.body ? JSON.stringify(parsed.data.body) : existing.bodyJson,
      isDefault: parsed.data.isDefault === undefined ? existing.isDefault : parsed.data.isDefault ? 1 : 0,
      revision: existing.revision + 1,
      updatedAt: nowIso(),
    })
    .where(and(eq(resumes.id, id), eq(resumes.revision, parsed.data.revision)))
    .returning();
  if (updated.length === 0) {
    return { ok: false, status: 409, code: "conflict", message: "母版已被更新，请刷新后重试" };
  }
  return { ok: true, resume: toRecord(updated[0]!) };
}

export async function deleteResume(db: D1Database, id: string): Promise<boolean> {
  const orm = drizzle(db);
  const existing = await orm.select().from(resumes).where(eq(resumes.id, id)).get();
  if (!existing) return false;
  await orm.delete(resumes).where(eq(resumes.id, id));
  return true;
}

export async function parseResumeDraft(
  db: D1Database,
  client: DeepSeekClient,
  input: unknown,
): Promise<
  | { ok: true; draft: ResumeDraft }
  | { ok: false; status: 400 | 422 | 429 | 502 | 504; code: string; message: string }
> {
  const parsed = resumeParseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "invalid_input", message: "请提供校对后的简历正文" };
  }
  const text = parsed.data.text.trim();
  if (!text) {
    return { ok: false, status: 400, code: "invalid_input", message: "简历正文是空的，请粘贴文本后再试" };
  }

  // 本应用 JSON 已是结构化母版，本地校验即可，不必再叫模型。
  if (parsed.data.source === "json" || isAppResumeJson(text)) {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      return { ok: false, status: 400, code: "invalid_input", message: "JSON 文件格式损坏，无法解析" };
    }
    const resume = resumeSchema.safeParse(payload);
    if (!resume.success) {
      return { ok: false, status: 400, code: "invalid_input", message: "JSON 不是本应用的简历格式" };
    }
    return { ok: true, draft: { saved: false, resume: resume.data } };
  }

  const split = splitResumeContacts(text);
  recordModelCall({ task: "parse", text: split.bodyForModel });
  const result = await client.parseResume({ text });
  if (!result.ok) {
    return result;
  }
  const resume: Resume = {
    ...result.data,
    basics: {
      name: split.contacts.name ?? "",
      phone: split.contacts.phone,
      email: split.contacts.email,
      city: split.contacts.city,
      links: split.contacts.links,
    },
  };
  return { ok: true, draft: { saved: false, resume, contacts: split.contacts } };
}

export async function generateResumeDraft(
  db: D1Database,
  client: DeepSeekClient,
  input: unknown,
): Promise<
  | { ok: true; draft: ResumeDraft }
  | { ok: false; status: 400 | 422 | 429 | 502 | 504; code: string; message: string }
> {
  const parsed = resumeGenerateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "invalid_input", message: "生成选项不正确" };
  }
  const includeIds = parsed.data.includeIds ?? [];
  const excludeIds = parsed.data.excludeIds ?? [];
  if (includeIds.some((id) => excludeIds.includes(id))) {
    return { ok: false, status: 400, code: "invalid_input", message: "必选项目和排除项目不能重叠" };
  }

  const profile = await getProfile(db);
  const projects = await listProjects(db);
  const enabled = projects.filter((item) => item.enabled);
  const selected = enabled.filter((item) => {
    if (excludeIds.includes(item.id)) return false;
    if (includeIds.length > 0) return includeIds.includes(item.id);
    return true;
  });

  const profileText = [
    ...profile.work.map((item) => `${item.company} ${item.title ?? ""} ${item.period ?? ""}\n${item.responsibilities ?? ""}\n${item.notes ?? ""}`),
    ...profile.education.map((item) => `${item.school} ${item.degree ?? ""} ${item.period ?? ""}\n${item.details ?? ""}`),
  ]
    .join("\n")
    .trim();

  if (!profileText && selected.length === 0) {
    return { ok: false, status: 422, code: "insufficient_material", message: "还没有可用资料。请先导入旧简历，或补充工作经历并启用项目。" };
  }

  const modelInput = {
    task: "generate",
    profileText,
    projects: selected.map((item) => ({ id: item.id, name: item.name, markdown: item.markdown })),
    targetRole: parsed.data.targetRole,
    pageTarget: parsed.data.pageTarget ?? 1,
    focus: parsed.data.focus,
  };
  recordModelCall(modelInput);
  const result = await client.generateResume({
    profileText,
    projects: modelInput.projects,
    targetRole: parsed.data.targetRole,
    pageTarget: parsed.data.pageTarget ?? 1,
    focus: parsed.data.focus,
  });
  if (!result.ok) return result;

  // 生成结果里的联系方式仍以本人资料为准，模型不能改写。
  const resume: Resume = {
    ...result.data,
    basics: {
      name: profile.basics.name,
      phone: profile.basics.phone,
      email: profile.basics.email,
      city: profile.basics.city,
      links: profile.basics.links,
    },
    pageTarget: parsed.data.pageTarget ?? result.data.pageTarget,
    targetRole: parsed.data.targetRole ?? result.data.targetRole,
  };
  return { ok: true, draft: { saved: false, resume } };
}
