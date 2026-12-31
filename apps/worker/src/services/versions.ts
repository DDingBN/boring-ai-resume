import {
  TEMPLATE_VERSION,
  applyDecisions,
  findResumePlaceholders,
  resumeSchema,
  resumeVersionSchema,
  versionCreateSchema,
  type ResumeVersion,
} from "@boring-ai-resume/shared";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { resumeVersions } from "../db/schema";
import { nowIso } from "../http";
import { getDraft } from "./drafts";
import { getJob } from "./jobs";
import { getResume } from "./resumes";

function toVersion(row: typeof resumeVersions.$inferSelect): ResumeVersion {
  return resumeVersionSchema.parse({
    id: row.id,
    jobId: row.jobId,
    versionNo: row.versionNo,
    body: resumeSchema.parse(JSON.parse(row.bodyJson)),
    templateVersion: row.templateVersion,
    baseName: row.baseName,
    jdRevision: row.jdRevision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export async function listVersions(db: D1Database, jobId: string): Promise<ResumeVersion[]> {
  const orm = drizzle(db);
  const rows = await orm
    .select()
    .from(resumeVersions)
    .where(eq(resumeVersions.jobId, jobId))
    .orderBy(desc(resumeVersions.versionNo));
  return rows.map(toVersion);
}

export async function getVersion(db: D1Database, id: string): Promise<ResumeVersion | null> {
  const orm = drizzle(db);
  const row = await orm.select().from(resumeVersions).where(eq(resumeVersions.id, id)).get();
  return row ? toVersion(row) : null;
}

export async function createVersion(
  db: D1Database,
  jobId: string,
  input: unknown,
): Promise<
  | { ok: true; version: ResumeVersion }
  | { ok: false; status: 400 | 404 | 409 | 422; code: string; message: string }
> {
  const parsed = versionCreateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "invalid_input", message: "请先保存当前审核结果再导出" };
  }
  const job = await getJob(db, jobId);
  if (!job) {
    return { ok: false, status: 404, code: "not_found", message: "岗位不存在" };
  }
  const draft = await getDraft(db, jobId);
  if (!draft) {
    return { ok: false, status: 404, code: "not_found", message: "还没有可导出的定制草稿" };
  }
  if (draft.revision !== parsed.data.draftRevision) {
    return { ok: false, status: 409, code: "conflict", message: "草稿已被更新，请刷新后再导出" };
  }

  // 打印内容以服务端按当前决定重算的结果为准，不直接相信浏览器里的预览。
  const body = applyDecisions(draft.base, draft.suggestions, draft.decisions);
  const hits = findResumePlaceholders(body);
  if (hits.length > 0) {
    return { ok: false, status: 422, code: "placeholder_blocked", message: `还有未处理的占位符：${hits[0]?.text}` };
  }

  const resume = draft.baseResumeId ? await getResume(db, draft.baseResumeId) : null;
  const orm = drizzle(db);
  const existing = await orm
    .select()
    .from(resumeVersions)
    .where(eq(resumeVersions.jobId, jobId))
    .orderBy(desc(resumeVersions.versionNo));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await orm
      .select()
      .from(resumeVersions)
      .where(eq(resumeVersions.jobId, jobId))
      .orderBy(desc(resumeVersions.versionNo));
    const versionNo = (latest[0]?.versionNo ?? 0) + 1;
    const timestamp = nowIso();
    const id = crypto.randomUUID();
    try {
      await orm.insert(resumeVersions).values({
        id,
        jobId,
        versionNo,
        bodyJson: JSON.stringify(body),
        templateVersion: TEMPLATE_VERSION,
        baseName: resume?.name ?? null,
        jdRevision: draft.jdRevision,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      const created = await getVersion(db, id);
      return { ok: true, version: created! };
    } catch {
      if (attempt === 2) {
        return { ok: false, status: 409, code: "conflict", message: "版本号冲突，请重试导出" };
      }
    }
  }
  return { ok: false, status: 409, code: "conflict", message: "版本号冲突，请重试导出" };
}
