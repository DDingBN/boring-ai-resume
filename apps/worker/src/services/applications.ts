import {
  applicationSchema,
  applicationWriteSchema,
  beijingToday,
  isBeijingDate,
  type ApplicationRecord,
} from "@boring-ai-resume/shared";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { applications } from "../db/schema";
import { nowIso } from "../http";
import { getVersion } from "./versions";

function toApplication(row: typeof applications.$inferSelect): ApplicationRecord {
  return applicationSchema.parse({
    id: row.id,
    jobId: row.jobId,
    versionId: row.versionId,
    appliedDate: row.appliedDate,
    syncState: row.syncState,
    notionPageId: row.notionPageId,
    notionUrl: row.notionUrl,
    lastErrorCode: row.lastErrorCode,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    candidates: parseCandidates(row.notionCandidatesJson),
    syncMessage: row.syncMessage,
  });
}

function parseCandidates(raw: string | null) {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function isNotionSyncConfigured(env: { NOTION_MODE?: string; NOTION_TOKEN?: string; NOTION_DATABASE_ID?: string; NOTION_DATA_SOURCE_ID?: string }) {
  const mode = (env.NOTION_MODE ?? "").trim();
  if (mode === "mock") return true;
  if (mode === "unconfigured") return false;
  return Boolean(env.NOTION_TOKEN && (env.NOTION_DATA_SOURCE_ID || env.NOTION_DATABASE_ID));
}

export async function getApplicationByJob(db: D1Database, jobId: string): Promise<ApplicationRecord | null> {
  const orm = drizzle(db);
  const row = await orm.select().from(applications).where(eq(applications.jobId, jobId)).get();
  return row ? toApplication(row) : null;
}

export async function getApplication(db: D1Database, id: string): Promise<ApplicationRecord | null> {
  const orm = drizzle(db);
  const row = await orm.select().from(applications).where(eq(applications.id, id)).get();
  return row ? toApplication(row) : null;
}

export async function saveApplication(
  db: D1Database,
  jobId: string,
  input: unknown,
): Promise<
  | { ok: true; application: ApplicationRecord }
  | { ok: false; status: 400 | 404 | 409; code: string; message: string }
> {
  const parsed = applicationWriteSchema.safeParse({
    appliedDate: beijingToday(),
    ...(typeof input === "object" && input ? input : {}),
  });
  if (!parsed.success || !isBeijingDate(parsed.data.appliedDate)) {
    return { ok: false, status: 400, code: "invalid_input", message: "请选择实际投递的版本和日期" };
  }

  const version = await getVersion(db, parsed.data.versionId);
  if (!version) {
    return { ok: false, status: 404, code: "not_found", message: "所选简历版本不存在" };
  }
  if (version.jobId !== jobId) {
    return { ok: false, status: 409, code: "version_mismatch", message: "只能绑定当前岗位自己的简历版本" };
  }

  const existing = await getApplicationByJob(db, jobId);
  const timestamp = nowIso();
  const orm = drizzle(db);

  if (!existing) {
    const id = crypto.randomUUID();
    await orm.insert(applications).values({
      id,
      jobId,
      versionId: version.id,
      appliedDate: parsed.data.appliedDate,
      syncState: "unconfigured",
      notionBlockId: null,
      notionCandidatesJson: null,
      syncMessage: null,
      syncLockUntil: null,
      notionPageId: null,
      notionUrl: null,
      lastErrorCode: null,
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const created = await getApplication(db, id);
    return { ok: true, application: created! };
  }

  if (
    existing.versionId === version.id &&
    existing.appliedDate === parsed.data.appliedDate
  ) {
    return { ok: true, application: existing };
  }
  if (parsed.data.confirmChange !== true) {
    return { ok: false, status: 409, code: "confirm_required", message: "更正投递日期或版本前请明确确认" };
  }
  if (parsed.data.revision && parsed.data.revision !== existing.revision) {
    return { ok: false, status: 409, code: "conflict", message: "投递记录已被更新，请刷新后重试" };
  }

  await orm
    .update(applications)
    .set({
      versionId: version.id,
      appliedDate: parsed.data.appliedDate,
      revision: existing.revision + 1,
      updatedAt: timestamp,
    })
    .where(and(eq(applications.id, existing.id), eq(applications.revision, existing.revision)));
  const updated = await getApplication(db, existing.id);
  return { ok: true, application: updated! };
}
