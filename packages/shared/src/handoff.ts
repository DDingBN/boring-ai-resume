/**
 * 插件把岗位交给工作台时用的一次性包裹。
 * 地址栏只带随机编号，不带 JD、简历或密钥。过期或用过的编号都不能再取。
 */

export const HANDOFF_TTL_MS = 10 * 60 * 1000;
export const HANDOFF_MESSAGE_SOURCE = "boring-ai-resume";

export type HandoffIntent = "save" | "analyze";

export type HandoffJobPayload = {
  company: string;
  title: string;
  jdText: string;
  source?: string;
  sourceUrl?: string;
  sourceJobId?: string;
  salary?: string;
  city?: string;
};

export type HandoffRecord = {
  id: string;
  intent: HandoffIntent;
  job: HandoffJobPayload;
  expiresAt: number;
  consumed: boolean;
};

export function createHandoffRecord(
  intent: HandoffIntent,
  job: HandoffJobPayload,
  now = Date.now(),
  id: string = crypto.randomUUID(),
): HandoffRecord {
  return {
    id,
    intent,
    job,
    expiresAt: now + HANDOFF_TTL_MS,
    consumed: false,
  };
}

export function readHandoffIdFromHash(hash: string): string | null {
  const matched = hash.match(/^#import=([A-Za-z0-9_-]+)$/);
  return matched?.[1] ?? null;
}

export function isHandoffExpired(record: HandoffRecord, now = Date.now()): boolean {
  return record.expiresAt <= now;
}

export function takeHandoffRecord(
  record: HandoffRecord | null | undefined,
  now = Date.now(),
): { ok: true; record: HandoffRecord } | { ok: false; reason: "missing" | "expired" | "replayed" } {
  if (!record) return { ok: false, reason: "missing" };
  if (record.consumed) return { ok: false, reason: "replayed" };
  if (isHandoffExpired(record, now)) return { ok: false, reason: "expired" };
  return { ok: true, record: { ...record, consumed: true } };
}
