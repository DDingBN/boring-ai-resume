import {
  analysisSchema,
  computeDedupeKey,
  formatValidationMessage,
  jobAnalyzeSchema,
  jobCreateSchema,
  jobPatchSchema,
  jobSchema,
  type Analysis,
  type Job,
  type JobSaveResult,
} from "@boring-ai-resume/shared";
import { and, desc, eq, like, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { applications, drafts, jobs } from "../db/schema";
import type { DeepSeekClient } from "../deepseek/client";
import { nowIso } from "../http";
import { recordModelCall } from "../model-calls";

export async function listJobs(db: D1Database, query?: string): Promise<Job[]> {
  const orm = drizzle(db);
  const rows = query?.trim()
    ? await orm
        .select()
        .from(jobs)
        .where(or(like(jobs.company, `%${query.trim()}%`), like(jobs.title, `%${query.trim()}%`)))
        .orderBy(desc(jobs.updatedAt))
    : await orm.select().from(jobs).orderBy(desc(jobs.updatedAt));
  const result: Job[] = [];
  for (const row of rows) {
    result.push(await toJob(db, row));
  }
  return result;
}

export async function getJob(db: D1Database, id: string): Promise<Job | null> {
  const orm = drizzle(db);
  const row = await orm.select().from(jobs).where(eq(jobs.id, id)).get();
  return row ? toJob(db, row) : null;
}

export async function saveJob(db: D1Database, input: unknown): Promise<
  | { ok: true; result: JobSaveResult }
  | { ok: false; status: 400; code: string; message: string }
> {
  const parsed = jobCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      message: formatValidationMessage(parsed.error, "岗位信息不完整或格式不正确"),
    };
  }

  const dedupeKey = computeDedupeKey(parsed.data);
  const orm = drizzle(db);

  // 有可靠职位身份时，重复收藏直接返回旧记录，不新建，也不调用模型。
  if (dedupeKey) {
    const existing = await orm.select().from(jobs).where(eq(jobs.dedupeKey, dedupeKey)).get();
    if (existing) {
      return {
        ok: true,
        result: {
          job: await toJob(db, existing),
          duplicate: true,
          jdChanged: existing.jdText !== parsed.data.jdText,
          similar: [],
        },
      };
    }
  }

  const similarRows =
    dedupeKey === null
      ? await orm
          .select()
          .from(jobs)
          .where(and(eq(jobs.company, parsed.data.company), eq(jobs.title, parsed.data.title)))
      : [];

  const timestamp = nowIso();
  const id = crypto.randomUUID();
  try {
    await orm.insert(jobs).values({
      id,
      company: parsed.data.company,
      title: parsed.data.title,
      jdText: parsed.data.jdText,
      source: parsed.data.source ?? null,
      sourceUrl: parsed.data.sourceUrl ?? null,
      dedupeKey,
      salary: parsed.data.salary ?? null,
      city: parsed.data.city ?? null,
      jdRevision: 1,
      analysisJson: null,
      analysisRevision: null,
      analysisToken: null,
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  } catch (error) {
    // 并发收藏同一可靠职位时，唯一索引会挡住第二行。这时返回已有记录，而不是报 500。
    if (dedupeKey) {
      const raced = await orm.select().from(jobs).where(eq(jobs.dedupeKey, dedupeKey)).get();
      if (raced) {
        return {
          ok: true,
          result: {
            job: await toJob(db, raced),
            duplicate: true,
            jdChanged: raced.jdText !== parsed.data.jdText,
            similar: [],
          },
        };
      }
    }
    throw error;
  }

  const created = await getJob(db, id);
  const similar: Job[] = [];
  for (const row of similarRows) {
    similar.push(await toJob(db, row));
  }
  return {
    ok: true,
    result: {
      job: created!,
      duplicate: false,
      jdChanged: false,
      similar,
    },
  };
}

export async function patchJob(db: D1Database, id: string, input: unknown): Promise<
  | { ok: true; job: Job }
  | { ok: false; status: 400 | 404 | 409; code: string; message: string }
> {
  const parsed = jobPatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      message: formatValidationMessage(parsed.error, "岗位更新内容不正确"),
    };
  }
  const orm = drizzle(db);
  const existing = await orm.select().from(jobs).where(eq(jobs.id, id)).get();
  if (!existing) {
    return { ok: false, status: 404, code: "not_found", message: "岗位不存在" };
  }
  if (existing.revision !== parsed.data.revision) {
    return { ok: false, status: 409, code: "conflict", message: "岗位已被更新，请刷新后重试" };
  }

  const nextJd = parsed.data.jdText ?? existing.jdText;
  const jdChanged = nextJd !== existing.jdText;
  if (jdChanged && parsed.data.confirmJdUpdate !== true) {
    return { ok: false, status: 409, code: "jd_confirm_required", message: "正文有变化，请确认后再更新" };
  }

  const updatedRows = await orm
    .update(jobs)
    .set({
      company: parsed.data.company ?? existing.company,
      title: parsed.data.title ?? existing.title,
      jdText: nextJd,
      source: parsed.data.source ?? existing.source,
      sourceUrl: parsed.data.sourceUrl ?? existing.sourceUrl,
      salary: parsed.data.salary ?? existing.salary,
      city: parsed.data.city ?? existing.city,
      jdRevision: jdChanged ? existing.jdRevision + 1 : existing.jdRevision,
      // 正文改了只让旧摘要过期，先留着给用户对照；正在路上的旧分析请求也一并作废。
      analysisJson: existing.analysisJson,
      analysisRevision: existing.analysisRevision,
      analysisToken: jdChanged ? null : existing.analysisToken,
      revision: existing.revision + 1,
      updatedAt: nowIso(),
    })
    .where(and(eq(jobs.id, id), eq(jobs.revision, parsed.data.revision)))
    .returning();

  if (updatedRows.length === 0) {
    return { ok: false, status: 409, code: "conflict", message: "岗位已被更新，请刷新后重试" };
  }

  const updated = await getJob(db, id);
  return { ok: true, job: updated! };
}

async function toJob(db: D1Database, row: typeof jobs.$inferSelect): Promise<Job> {
  const orm = drizzle(db);
  const application = await orm.select().from(applications).where(eq(applications.jobId, row.id)).get();
  const draft = await orm.select({ id: drafts.id }).from(drafts).where(eq(drafts.jobId, row.id)).get();
  return jobSchema.parse({
    id: row.id,
    company: row.company,
    title: row.title,
    jdText: row.jdText,
    source: row.source,
    sourceUrl: row.sourceUrl,
    dedupeKey: row.dedupeKey,
    salary: row.salary,
    city: row.city,
    jdRevision: row.jdRevision,
    analysis: row.analysisJson ? analysisSchema.parse(JSON.parse(row.analysisJson)) : null,
    analysisRevision: row.analysisRevision,
    analysisStale: Boolean(row.analysisJson) && row.analysisRevision !== row.jdRevision,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    appliedDate: application?.appliedDate ?? null,
    hasDraft: Boolean(draft),
  });
}

/** 仅当这次分析仍对应当前 JD 和当前请求时才写入，避免晚到的旧结果盖住新摘要。 */
export async function persistAnalysisIfCurrent(
  db: D1Database,
  input: {
    jobId: string;
    jdRevision: number;
    token: string;
    analysis: Analysis;
  },
): Promise<boolean> {
  const orm = drizzle(db);
  const updated = await orm
    .update(jobs)
    .set({
      analysisJson: JSON.stringify(input.analysis),
      analysisRevision: input.jdRevision,
      updatedAt: nowIso(),
    })
    .where(and(eq(jobs.id, input.jobId), eq(jobs.jdRevision, input.jdRevision), eq(jobs.analysisToken, input.token)))
    .returning();
  return updated.length > 0;
}

export async function analyzeJob(
  db: D1Database,
  client: DeepSeekClient,
  id: string,
  input: unknown,
): Promise<
  | { ok: true; analysis: Analysis }
  | { ok: false; status: 400 | 404 | 409 | 422 | 429 | 502 | 504; code: string; message: string }
> {
  const parsed = jobAnalyzeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "invalid_input", message: "请提供当前 JD 版本后再分析" };
  }

  const orm = drizzle(db);
  const existing = await orm.select().from(jobs).where(eq(jobs.id, id)).get();
  if (!existing) {
    return { ok: false, status: 404, code: "not_found", message: "岗位不存在" };
  }
  if (existing.jdRevision !== parsed.data.jdRevision) {
    return { ok: false, status: 409, code: "jd_revision_mismatch", message: "JD 已更新，请按新正文重新分析" };
  }

  const cacheHit =
    parsed.data.force !== true &&
    existing.analysisJson &&
    existing.analysisRevision === existing.jdRevision;
  if (cacheHit) {
    return { ok: true, analysis: analysisSchema.parse(JSON.parse(existing.analysisJson!)) };
  }

  const token = crypto.randomUUID();
  await orm.update(jobs).set({ analysisToken: token, updatedAt: nowIso() }).where(eq(jobs.id, id));

  // 分析只把 JD 交给模型，不附带简历、评分或定制材料。
  recordModelCall({ task: "analyze", jdText: existing.jdText });
  const result = await client.analyzeJd({ jdText: existing.jdText });
  if (!result.ok) {
    return result;
  }

  const wrote = await persistAnalysisIfCurrent(db, {
    jobId: id,
    jdRevision: parsed.data.jdRevision,
    token,
    analysis: result.data,
  });
  if (!wrote) {
    const latest = await getJob(db, id);
    if (latest?.analysis && latest.analysisRevision === latest.jdRevision) {
      return { ok: true, analysis: latest.analysis };
    }
    return { ok: false, status: 409, code: "analysis_stale", message: "分析期间 JD 已更新，请重新分析" };
  }
  return { ok: true, analysis: result.data };
}
