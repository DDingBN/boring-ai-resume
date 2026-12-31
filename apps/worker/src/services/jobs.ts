import {
  analysisSchema,
  applicationSchema,
  computeDedupeKey,
  countDraftSuggestions,
  deriveJobProgressStatus,
  formatValidationMessage,
  jobAnalyzeSchema,
  jobCreateSchema,
  jobPatchSchema,
  jobSchema,
  type Analysis,
  type Job,
  type JobSaveResult,
} from "@boring-ai-resume/shared";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { jobs } from "../db/schema";
import type { DeepSeekClient } from "../deepseek/client";
import { nowIso } from "../http";
import { recordModelCall } from "../model-calls";

/** 列表和详情共用这一条只读查询：岗位本身，加上草稿、投递和最新版本号。不读母版副本和版本正文。 */
const JOB_AGGREGATE_SQL = `
SELECT
  j.id,
  j.company,
  j.title,
  j.jd_text,
  j.source,
  j.source_url,
  j.dedupe_key,
  j.salary,
  j.city,
  j.jd_revision,
  j.analysis_json,
  j.analysis_revision,
  j.revision,
  j.created_at,
  j.updated_at,
  d.suggestions_json,
  d.decisions_json,
  d.jd_revision AS draft_jd_revision,
  a.id AS application_id,
  a.job_id AS application_job_id,
  a.version_id,
  a.applied_date,
  a.sync_state,
  a.notion_page_id,
  a.notion_url,
  a.last_error_code,
  a.revision AS application_revision,
  a.created_at AS application_created_at,
  a.updated_at AS application_updated_at,
  av.version_no AS application_version_no,
  (SELECT MAX(v.version_no) FROM resume_versions v WHERE v.job_id = j.id) AS latest_version_no
FROM jobs j
LEFT JOIN drafts d ON d.job_id = j.id
LEFT JOIN applications a ON a.job_id = j.id
LEFT JOIN resume_versions av ON av.id = a.version_id
`;

type JobAggregateRow = {
  id: string;
  company: string;
  title: string;
  jd_text: string;
  source: string | null;
  source_url: string | null;
  dedupe_key: string | null;
  salary: string | null;
  city: string | null;
  jd_revision: number;
  analysis_json: string | null;
  analysis_revision: number | null;
  revision: number;
  created_at: string;
  updated_at: string;
  suggestions_json: string | null;
  decisions_json: string | null;
  draft_jd_revision: number | null;
  application_id: string | null;
  application_job_id: string | null;
  version_id: string | null;
  applied_date: string | null;
  sync_state: string | null;
  notion_page_id: string | null;
  notion_url: string | null;
  last_error_code: string | null;
  application_revision: number | null;
  application_created_at: string | null;
  application_updated_at: string | null;
  application_version_no: number | null;
  latest_version_no: number | null;
};

function parseJson<T>(value: string | null): T | null {
  if (!value) return null;
  return JSON.parse(value) as T;
}

function toJob(row: JobAggregateRow): Job {
  const suggestions = parseJson<Array<{ id: string }>>(row.suggestions_json);
  const decisions = parseJson<Record<string, { state?: string }>>(row.decisions_json);
  const counts = countDraftSuggestions(suggestions, decisions);
  const hasDraft = Boolean(row.suggestions_json);
  const analysis = row.analysis_json ? analysisSchema.parse(JSON.parse(row.analysis_json)) : null;
  const analysisStale = Boolean(row.analysis_json) && row.analysis_revision !== row.jd_revision;
  const latestVersionNo = row.latest_version_no ?? null;
  const application =
    row.application_id &&
    row.version_id &&
    row.applied_date &&
    row.sync_state &&
    row.application_revision &&
    row.application_version_no
      ? {
          ...applicationSchema.parse({
            id: row.application_id,
            jobId: row.application_job_id ?? row.id,
            versionId: row.version_id,
            appliedDate: row.applied_date,
            syncState: row.sync_state,
            notionPageId: row.notion_page_id,
            notionUrl: row.notion_url,
            lastErrorCode: row.last_error_code,
            revision: row.application_revision,
            createdAt: row.application_created_at,
            updatedAt: row.application_updated_at,
          }),
          versionNo: row.application_version_no,
        }
      : null;
  const progressStatus = deriveJobProgressStatus({
    hasApplication: Boolean(application),
    latestVersionNo,
    hasDraft,
    pendingSuggestionCount: counts.pendingSuggestionCount,
    hasAnalysis: Boolean(analysis),
    analysisStale,
  });

  return jobSchema.parse({
    id: row.id,
    company: row.company,
    title: row.title,
    jdText: row.jd_text,
    source: row.source,
    sourceUrl: row.source_url,
    dedupeKey: row.dedupe_key,
    salary: row.salary,
    city: row.city,
    jdRevision: row.jd_revision,
    analysis,
    analysisRevision: row.analysis_revision,
    analysisStale,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    appliedDate: application?.appliedDate ?? null,
    hasDraft,
    pendingSuggestionCount: counts.pendingSuggestionCount,
    suggestionCount: counts.suggestionCount,
    draftStale: hasDraft && row.draft_jd_revision !== row.jd_revision,
    latestVersionNo,
    application,
    progressStatus,
  });
}

async function queryJobs(db: D1Database, whereSql: string, binds: unknown[]): Promise<Job[]> {
  const statement = db.prepare(`${JOB_AGGREGATE_SQL} ${whereSql} ORDER BY j.updated_at DESC`);
  const result = binds.length > 0 ? await statement.bind(...binds).all<JobAggregateRow>() : await statement.all<JobAggregateRow>();
  return (result.results ?? []).map(toJob);
}

export async function listJobs(db: D1Database, query?: string): Promise<Job[]> {
  const keyword = query?.trim();
  if (keyword) {
    return queryJobs(db, "WHERE j.company LIKE ? OR j.title LIKE ?", [`%${keyword}%`, `%${keyword}%`]);
  }
  return queryJobs(db, "", []);
}

export async function getJob(db: D1Database, id: string): Promise<Job | null> {
  const rows = await queryJobs(db, "WHERE j.id = ?", [id]);
  return rows[0] ?? null;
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
    const existing = await orm.select({ id: jobs.id, jdText: jobs.jdText }).from(jobs).where(eq(jobs.dedupeKey, dedupeKey)).get();
    if (existing) {
      const job = await getJob(db, existing.id);
      return {
        ok: true,
        result: {
          job: job!,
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
          .select({ id: jobs.id })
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
      const raced = await orm.select({ id: jobs.id, jdText: jobs.jdText }).from(jobs).where(eq(jobs.dedupeKey, dedupeKey)).get();
      if (raced) {
        const job = await getJob(db, raced.id);
        return {
          ok: true,
          result: {
            job: job!,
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
    const item = await getJob(db, row.id);
    if (item) similar.push(item);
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
