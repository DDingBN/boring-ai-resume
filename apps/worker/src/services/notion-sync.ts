import {
  applicationSyncSchema,
  type ApplicationRecord,
  type NotionCandidate,
} from "@boring-ai-resume/shared";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { applications, jobs, resumeVersions } from "../db/schema";
import type { Env } from "../env";
import { nowIso } from "../http";
import { createLiveNotionClient, resolveNotionMode } from "../notion/live-client";
import { createMockNotionClient, mockFailureForCompany } from "../notion/mock-client";
import { setMockNotionFailure } from "../notion/mock-store";
import type { NotionClient, NotionJobPayload } from "../notion/types";
import { getApplication } from "./applications";

export async function syncApplication(
  env: Env,
  applicationId: string,
  input: unknown,
): Promise<
  | { ok: true; application: ApplicationRecord }
  | { ok: false; status: 400 | 404 | 409; code: string; message: string }
> {
  const parsed = applicationSyncSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return { ok: false, status: 400, code: "invalid_input", message: "同步请求格式不正确" };
  }

  const current = await getApplication(env.DB, applicationId);
  if (!current) {
    return { ok: false, status: 404, code: "not_found", message: "投递记录不存在" };
  }
  if (parsed.data.revision && parsed.data.revision !== current.revision) {
    return { ok: false, status: 409, code: "conflict", message: "投递记录已被更新，请刷新后重试" };
  }

  const mode = resolveNotionMode(env);
  if (mode === "unconfigured") {
    await patchSync(env.DB, current, {
      syncState: "unconfigured",
      lastErrorCode: null,
      syncMessage: "尚未配置 Notion，投递已记录在工作台。",
    });
    return { ok: true, application: (await getApplication(env.DB, applicationId))! };
  }

  if (current.syncState === "synced" && current.notionPageId && !parsed.data.resolution) {
    return { ok: true, application: current };
  }
  if (current.syncState === "syncing") {
    const lockUntil = await readLockUntil(env.DB, current.id);
    if (lockUntil && Date.parse(lockUntil) > Date.now()) {
      return { ok: false, status: 409, code: "syncing", message: "正在同步，请稍后再试" };
    }
    // 锁过期说明上次同步中断，结果未知，必须先核对，不能直接再建一页。
    await patchSync(env.DB, current, {
      syncState: "needs_check",
      lastErrorCode: "sync_interrupted",
      syncMessage: "上次同步中断，结果未知。请先核对 Notion，再决定更新或新建。",
    });
    return { ok: true, application: (await getApplication(env.DB, applicationId))! };
  }
  if (parsed.data.resolution && current.syncState !== "needs_check") {
    return { ok: false, status: 409, code: "resolution_not_needed", message: "当前状态不需要核对候选记录" };
  }

  const payload = await loadPayload(env, current);
  if (!payload) {
    return { ok: false, status: 404, code: "not_found", message: "找不到对应的岗位或简历版本" };
  }

  const claimed = await claimSync(env.DB, current);
  if (!claimed) {
    return { ok: false, status: 409, code: "syncing", message: "正在同步，请稍后再试" };
  }

  const client = mode === "mock" ? createMockNotionClient() : createLiveNotionClient(env);
  if (mode === "mock") {
    const planned = mockFailureForCompany(payload.company);
    if (planned) setMockNotionFailure(planned);
  }

  try {
    if (parsed.data.resolution?.action === "link") {
      const pageId = parsed.data.resolution.pageId;
      const page = await client.getPage(pageId);
      const allowed = (current.candidates ?? []).some((item) => item.pageId === pageId);
      if (!page || !allowed) {
        await patchSync(env.DB, claimed, {
          syncState: "needs_check",
          lastErrorCode: "invalid_page",
          syncMessage: "所选 Notion 页面不属于当前求职库，请重新选择。",
        });
        return { ok: false, status: 400, code: "invalid_page", message: "所选 Notion 页面不属于当前求职库，请重新选择。" };
      }
      const updated = await client.updateMappedFields(page.pageId, payload, null);
      await patchSync(env.DB, claimed, {
        syncState: "synced",
        notionPageId: updated.pageId,
        notionUrl: updated.url,
        notionBlockId: updated.blockId,
        notionCandidatesJson: null,
        lastErrorCode: null,
        syncMessage: "已更新所选 Notion 记录。",
      });
      return { ok: true, application: (await getApplication(env.DB, applicationId))! };
    }

    if (parsed.data.resolution?.action === "create") {
      const created = await client.createPage(payload);
      await patchSync(env.DB, claimed, {
        syncState: "synced",
        notionPageId: created.pageId,
        notionUrl: created.url,
        notionBlockId: created.blockId,
        notionCandidatesJson: null,
        lastErrorCode: null,
        syncMessage: "已按你的确认新建 Notion 记录。",
      });
      return { ok: true, application: (await getApplication(env.DB, applicationId))! };
    }

    if (current.syncState === "needs_check" && !parsed.data.resolution) {
      // 结果未知或已有候选时，必须先让用户核对。这里只重新查询，不新建页面。
      const candidates = uniqueCandidates(await client.queryByCompany(payload.company, payload.sourceUrl));
      await patchSync(env.DB, claimed, {
        syncState: "needs_check",
        notionCandidatesJson: JSON.stringify(candidates.length > 0 ? candidates : current.candidates ?? []),
        lastErrorCode: current.lastErrorCode,
        syncMessage: current.syncMessage ?? "请先核对 Notion 记录，再决定更新或新建。",
      });
      return { ok: true, application: (await getApplication(env.DB, applicationId))! };
    }

    if (current.notionPageId) {
      const updated = await client.updateMappedFields(current.notionPageId, payload, null);
      await patchSync(env.DB, claimed, {
        syncState: "synced",
        notionPageId: updated.pageId,
        notionUrl: updated.url,
        notionBlockId: updated.blockId,
        lastErrorCode: null,
        syncMessage: "已同步到已关联的 Notion 记录。",
      });
      return { ok: true, application: (await getApplication(env.DB, applicationId))! };
    }

    // 先按公司名找候选人，有候选就停下来等用户确认，绝不直接新建或覆盖。
    const candidates = uniqueCandidates(await client.queryByCompany(payload.company, payload.sourceUrl));
    if (candidates.length > 0) {
      await patchSync(env.DB, claimed, {
        syncState: "needs_check",
        notionCandidatesJson: JSON.stringify(candidates),
        lastErrorCode: null,
        syncMessage: "Notion 中已有同名或相近公司记录，请确认更新哪一条或新建。",
      });
      return { ok: true, application: (await getApplication(env.DB, applicationId))! };
    }

    const created = await client.createPage(payload);
    await patchSync(env.DB, claimed, {
      syncState: "synced",
      notionPageId: created.pageId,
      notionUrl: created.url,
      notionBlockId: created.blockId,
      lastErrorCode: null,
      syncMessage: "已同步到 Notion。",
    });
    return { ok: true, application: (await getApplication(env.DB, applicationId))! };
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "notion_failed";
    if (code === "notion_timeout") {
      let candidatesJson: string | null = null;
      try {
        const candidates = uniqueCandidates(await client.queryByCompany(payload.company, payload.sourceUrl));
        candidatesJson = JSON.stringify(candidates);
      } catch {
        candidatesJson = claimed.candidates ? JSON.stringify(claimed.candidates) : null;
      }
      await patchSync(env.DB, claimed, {
        syncState: "needs_check",
        notionCandidatesJson: candidatesJson,
        lastErrorCode: "notion_timeout",
        syncMessage: "同步结果未知，请先核对 Notion 后再决定是否重试。不要直接重复建页。",
      });
    } else {
      await patchSync(env.DB, claimed, {
        syncState: "failed",
        lastErrorCode: "notion_failed",
        syncMessage: "同步失败，本地投递记录已保留，可以重试。",
      });
    }
    return { ok: true, application: (await getApplication(env.DB, applicationId))! };
  }
}

async function loadPayload(env: Env, application: ApplicationRecord): Promise<NotionJobPayload | null> {
  const orm = drizzle(env.DB);
  const job = await orm.select().from(jobs).where(eq(jobs.id, application.jobId)).get();
  const version = await orm.select().from(resumeVersions).where(eq(resumeVersions.id, application.versionId)).get();
  if (!job || !version) return null;
  const origin = (env.APP_ORIGIN ?? "").split(",")[0]?.trim() || "";
  return {
    company: job.company,
    title: job.title,
    salary: job.salary,
    source: job.source,
    sourceUrl: job.sourceUrl,
    appliedDate: application.appliedDate,
    versionNo: version.versionNo,
    snapshotUrl: origin ? `${origin}/jobs/${job.id}` : `/jobs/${job.id}`,
    analysisSummary: null,
  };
}

async function readLockUntil(db: D1Database, id: string): Promise<string | null> {
  const row = await db.prepare("SELECT sync_lock_until FROM applications WHERE id = ?").bind(id).first<{ sync_lock_until: string | null }>();
  return row?.sync_lock_until ?? null;
}

async function claimSync(db: D1Database, current: ApplicationRecord): Promise<ApplicationRecord | null> {
  const orm = drizzle(db);
  const lockUntil = new Date(Date.now() + 30_000).toISOString();
  // 只有当前还不是同步中，或旧锁已经过期，才能拿到这次执行权。
  const updated = await db
    .prepare(
      `UPDATE applications
       SET sync_state = 'syncing', sync_lock_until = ?, updated_at = ?
       WHERE id = ?
         AND (sync_state != 'syncing' OR sync_lock_until IS NULL OR sync_lock_until <= ?)`,
    )
    .bind(lockUntil, nowIso(), current.id, nowIso())
    .run();
  if (!updated.success || (updated.meta.changes ?? 0) === 0) return null;
  return getApplication(db, current.id);
}

async function patchSync(
  db: D1Database,
  current: ApplicationRecord,
  patch: {
    syncState: ApplicationRecord["syncState"];
    notionPageId?: string | null;
    notionUrl?: string | null;
    notionBlockId?: string | null;
    notionCandidatesJson?: string | null;
    lastErrorCode?: string | null;
    syncMessage?: string | null;
  },
) {
  const orm = drizzle(db);
  await orm
    .update(applications)
    .set({
      syncState: patch.syncState,
      notionPageId: patch.notionPageId === undefined ? undefined : patch.notionPageId,
      notionUrl: patch.notionUrl === undefined ? undefined : patch.notionUrl,
      notionBlockId: patch.notionBlockId === undefined ? undefined : patch.notionBlockId,
      notionCandidatesJson: patch.notionCandidatesJson === undefined ? undefined : patch.notionCandidatesJson,
      lastErrorCode: patch.lastErrorCode === undefined ? undefined : patch.lastErrorCode,
      syncMessage: patch.syncMessage === undefined ? undefined : patch.syncMessage,
      syncLockUntil: null,
      updatedAt: nowIso(),
    })
    .where(eq(applications.id, current.id));
}

function uniqueCandidates(items: NotionCandidate[]): NotionCandidate[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.pageId)) return false;
    seen.add(item.pageId);
    return true;
  });
}
