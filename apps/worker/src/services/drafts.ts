import type { DeepSeekClient } from "../deepseek/client";

export async function tailorJob(
  _db: D1Database,
  _client: DeepSeekClient,
  _jobId: string,
  _input: unknown,
): Promise<
  | { ok: true; draft: unknown }
  | { ok: false; status: 400 | 404 | 409 | 422 | 429 | 502 | 504; code: string; message: string }
> {
  return { ok: false, status: 404, code: "not_found", message: "接口不存在" };
}
