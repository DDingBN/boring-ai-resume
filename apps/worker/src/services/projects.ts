import {
  MAX_PROJECT_MD_BYTES,
  formatValidationMessage,
  projectCreateSchema,
  projectPatchSchema,
  projectSchema,
  utf8ByteLength,
  type Project,
} from "@boring-ai-resume/shared";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { projects } from "../db/schema";
import { nowIso } from "../http";

function toProject(row: typeof projects.$inferSelect): Project {
  return projectSchema.parse({
    id: row.id,
    name: row.name,
    companyId: row.companyId,
    markdown: row.markdown,
    enabled: row.enabled === 1,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export async function listProjects(db: D1Database): Promise<Project[]> {
  const orm = drizzle(db);
  const rows = await orm.select().from(projects).orderBy(desc(projects.updatedAt));
  return rows.map(toProject);
}

export async function getProject(db: D1Database, id: string): Promise<Project | null> {
  const orm = drizzle(db);
  const row = await orm.select().from(projects).where(eq(projects.id, id)).get();
  return row ? toProject(row) : null;
}

export async function createProject(db: D1Database, input: unknown): Promise<
  | { ok: true; project: Project }
  | { ok: false; status: 400 | 413; code: string; message: string }
> {
  if (input && typeof input === "object" && "markdown" in input && typeof input.markdown === "string") {
    if (utf8ByteLength(input.markdown) > MAX_PROJECT_MD_BYTES) {
      return { ok: false, status: 413, code: "payload_too_large", message: "项目 Markdown 超过 128 KB，请精简后再上传" };
    }
  }
  const parsed = projectCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      message: formatValidationMessage(parsed.error, "请填写项目名称并提供 Markdown"),
    };
  }
  const timestamp = nowIso();
  const id = crypto.randomUUID();
  const orm = drizzle(db);
  // 上传只保存原文。默认停用，等本人确认贡献后才能用于生成。
  await orm.insert(projects).values({
    id,
    name: parsed.data.name,
    companyId: parsed.data.companyId ?? null,
    markdown: parsed.data.markdown,
    enabled: 0,
    revision: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const created = await getProject(db, id);
  return { ok: true, project: created! };
}

export async function patchProject(db: D1Database, id: string, input: unknown): Promise<
  | { ok: true; project: Project }
  | { ok: false; status: 400 | 404 | 409 | 413; code: string; message: string }
> {
  if (input && typeof input === "object" && "markdown" in input && typeof input.markdown === "string") {
    if (utf8ByteLength(input.markdown) > MAX_PROJECT_MD_BYTES) {
      return { ok: false, status: 413, code: "payload_too_large", message: "项目 Markdown 超过 128 KB，请精简后再上传" };
    }
  }
  const parsed = projectPatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      message: formatValidationMessage(parsed.error, "项目更新内容不正确"),
    };
  }
  if (parsed.data.enabled === true && parsed.data.confirmContribution !== true) {
    return { ok: false, status: 400, code: "confirm_required", message: "启用前请确认已核对本人贡献" };
  }
  const orm = drizzle(db);
  const existing = await orm.select().from(projects).where(eq(projects.id, id)).get();
  if (!existing) {
    return { ok: false, status: 404, code: "not_found", message: "项目不存在" };
  }
  if (existing.revision !== parsed.data.revision) {
    return { ok: false, status: 409, code: "conflict", message: "项目已被更新，请刷新后重试" };
  }
  const nextEnabled =
    parsed.data.enabled === undefined ? existing.enabled : parsed.data.enabled ? 1 : 0;
  const updated = await orm
    .update(projects)
    .set({
      name: parsed.data.name ?? existing.name,
      companyId: parsed.data.companyId === undefined ? existing.companyId : parsed.data.companyId,
      markdown: parsed.data.markdown ?? existing.markdown,
      enabled: nextEnabled,
      revision: existing.revision + 1,
      updatedAt: nowIso(),
    })
    .where(and(eq(projects.id, id), eq(projects.revision, parsed.data.revision)))
    .returning();
  if (updated.length === 0) {
    return { ok: false, status: 409, code: "conflict", message: "项目已被更新，请刷新后重试" };
  }
  return { ok: true, project: toProject(updated[0]!) };
}

export async function deleteProject(db: D1Database, id: string): Promise<boolean> {
  const orm = drizzle(db);
  const existing = await orm.select().from(projects).where(eq(projects.id, id)).get();
  if (!existing) return false;
  await orm.delete(projects).where(eq(projects.id, id));
  return true;
}
