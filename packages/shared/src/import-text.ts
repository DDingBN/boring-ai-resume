import { resumeSchema } from "./resume";

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_PROJECT_MD_BYTES = 128 * 1024;
export const MAX_MODEL_CHARS = 30_000;

export type ExtractClassify =
  | { ok: true; text: string }
  | { ok: false; reason: "empty" | "scanned" | "garbled" };

/** 判断抽取结果能不能进入校对。空白和扫描件要提示改用粘贴，不能假装成功。 */
export function classifyExtractedText(raw: string): ExtractClassify {
  const text = raw.replaceAll("\u0000", "").trim();
  if (!text) {
    return { ok: false, reason: "empty" };
  }
  const printable = text.replace(/[\s\u0001-\u001f]/g, "");
  const readable = printable.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "");
  if (readable.length < 8 || readable.length / Math.max(printable.length, 1) < 0.3) {
    return { ok: false, reason: "scanned" };
  }
  return { ok: true, text };
}

/** 只有本应用的简历 JSON 才能跳过模型，其它 JSON 仍走普通文本校对。 */
export function isAppResumeJson(text: string): boolean {
  try {
    return resumeSchema.safeParse(JSON.parse(text)).success;
  } catch {
    return false;
  }
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}
