import {
  analysisSchema,
  computeDedupeKey,
  formatValidationMessage,
  jobCreateSchema,
  jobPatchSchema,
  jobSchema,
  type Job,
  type JobSaveResult,
} from "@boring-ai-resume/shared";
import { and, desc, eq, like, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { applications, jobs } from "../db/schema";
import { nowIso } from "../http";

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
      analysisJson: jdChanged ? null : existing.analysisJson,
      analysisRevision: jdChanged ? null : existing.analysisRevision,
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
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    appliedDate: application?.appliedDate ?? null,
  });
}
