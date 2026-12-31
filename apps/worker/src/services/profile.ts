import { PROFILE_ID, emptyProfile, formatValidationMessage, profileSchema, profileWriteSchema, type Profile } from "@boring-ai-resume/shared";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { profiles } from "../db/schema";
import { nowIso } from "../http";

export async function getProfile(db: D1Database): Promise<Profile> {
  const orm = drizzle(db);
  const row = await orm.select().from(profiles).where(eq(profiles.id, PROFILE_ID)).get();
  if (!row) {
    const empty = emptyProfile();
    return {
      id: PROFILE_ID,
      ...empty,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
  }
  return profileSchema.parse({
    id: row.id,
    basics: JSON.parse(row.basicsJson),
    education: JSON.parse(row.educationJson),
    work: JSON.parse(row.workJson),
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export async function saveProfile(db: D1Database, input: unknown): Promise<
  | { ok: true; profile: Profile }
  | { ok: false; status: 400 | 409; code: string; message: string }
> {
  const parsed = profileWriteSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "invalid_input", message: formatValidationMessage(parsed.error, "个人资料格式不正确") };
  }

  const orm = drizzle(db);
  const existing = await orm.select().from(profiles).where(eq(profiles.id, PROFILE_ID)).get();
  const currentRevision = existing?.revision ?? 0;
  // 旧页面拿着过期 revision 再保存时拒绝，避免覆盖别人刚写下的新内容。
  if (parsed.data.revision !== currentRevision) {
    return { ok: false, status: 409, code: "conflict", message: "资料已被更新，请刷新后重试" };
  }

  const timestamp = nowIso();
  const nextRevision = currentRevision + 1;
  if (!existing) {
    try {
      await orm.insert(profiles).values({
        id: PROFILE_ID,
        basicsJson: JSON.stringify(parsed.data.basics),
        educationJson: JSON.stringify(parsed.data.education),
        workJson: JSON.stringify(parsed.data.work),
        revision: nextRevision,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    } catch {
      return { ok: false, status: 409, code: "conflict", message: "资料已被更新，请刷新后重试" };
    }
  } else {
    // 更新必须同时匹配当前 revision。两个请求同时保存时，后到的那次会改不到行并返回 409。
    const updated = await orm
      .update(profiles)
      .set({
        basicsJson: JSON.stringify(parsed.data.basics),
        educationJson: JSON.stringify(parsed.data.education),
        workJson: JSON.stringify(parsed.data.work),
        revision: nextRevision,
        updatedAt: timestamp,
      })
      .where(and(eq(profiles.id, PROFILE_ID), eq(profiles.revision, currentRevision)))
      .returning();
    if (updated.length === 0) {
      return { ok: false, status: 409, code: "conflict", message: "资料已被更新，请刷新后重试" };
    }
  }

  return { ok: true, profile: await getProfile(db) };
}
