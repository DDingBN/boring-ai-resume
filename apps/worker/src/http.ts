import type { Context } from "hono";
import type { Env } from "./env";

export type AppContext = Context<{ Bindings: Env; Variables: { requestId: string; ownerEmail: string } }>;

export function jsonError(
  c: AppContext,
  status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 504,
  code: string,
  message: string,
) {
  return c.json(
    {
      error: {
        code,
        message,
        requestId: c.get("requestId") ?? crypto.randomUUID(),
      },
    },
    status,
  );
}

export function jsonData<T>(c: AppContext, data: T, status: 200 | 201 = 200) {
  return c.json({ data }, status);
}

export function nowIso(): string {
  return new Date().toISOString();
}
