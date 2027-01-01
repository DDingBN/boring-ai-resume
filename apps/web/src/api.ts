export type ApiError = {
  error: { code: string; message: string; requestId: string };
};

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new Error("接口没有返回 JSON");
  }
  const body = (await response.json()) as { data: T } | ApiError;
  if (!response.ok) {
    const message = "error" in body ? body.error.message : "请求失败";
    const error = new Error(message) as Error & { status: number; code?: string };
    error.status = response.status;
    if ("error" in body) {
      error.code = body.error.code;
    }
    throw error;
  }
  return (body as { data: T }).data;
}
