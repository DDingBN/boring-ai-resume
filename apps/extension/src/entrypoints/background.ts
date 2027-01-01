import {
  createHandoffRecord,
  type HandoffIntent,
  type HandoffJobPayload,
  type HandoffRecord,
} from "@boring-ai-resume/shared";
import type { SaveJobRequest, SaveJobResponse } from "../messages";
import { readWorkbenchOrigin } from "../workbench";

const handoffMemory = new Map<string, HandoffRecord>();

export default defineBackground(() => {
  // 后台只处理用户点过的移交和保存，不会自己打开招聘页或轮询岗位。
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    void handleMessage(message, sender).then(sendResponse);
    return true;
  });
  void registerWorkbenchBridge();
});

async function registerWorkbenchBridge() {
  const origin = await readWorkbenchOrigin();
  if (origin === "http://127.0.0.1:8787" || origin === "http://localhost:8787") return;
  try {
    await chrome.scripting.registerContentScripts([
      {
        id: "workbench-bridge",
        matches: [`${origin}/*`],
        js: ["content-scripts/workbench.js"],
        runAt: "document_idle",
      },
    ]);
  } catch {
    // 已经注册过就不用重复登记。
  }
}

async function handleMessage(
  message: { type?: string; id?: string; intent?: SaveJobRequest["intent"]; job?: SaveJobRequest["job"] },
  sender: chrome.runtime.MessageSender,
) {
  if (message?.type === "SAVE_JOB" && message.job && message.intent) {
    return saveJobToWorkbench(message.intent, message.job);
  }
  if (message?.type === "CREATE_HANDOFF" && message.job && message.intent) {
    return createAndOpenHandoff(message.intent, message.job);
  }
  if (message?.type === "HANDOFF_PEEK" && message.id) {
    return peekHandoff(message.id, sender);
  }
  if (message?.type === "HANDOFF_ACK" && message.id) {
    return ackHandoff(message.id, sender);
  }
  return { ok: false, message: "无法识别的插件消息" };
}

async function saveJobToWorkbench(intent: HandoffIntent, job: HandoffJobPayload): Promise<SaveJobResponse> {
  const origin = await readWorkbenchOrigin();
  try {
    const response = await fetch(`${origin}/api/jobs`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(job),
    });
    const body = (await response.json().catch(() => null)) as
      | { data?: { job?: { id: string; jdRevision: number }; duplicate?: boolean; jdChanged?: boolean; similar?: unknown[] } }
      | { error?: { code?: string; message?: string } }
      | null;
    if (response.status === 401) {
      const viaPage = await saveViaOpenWorkbench(origin, job);
      if (viaPage) return viaPage;
    }
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        code: body && "error" in body ? (body.error?.code ?? "request_failed") : "request_failed",
        message:
          body && "error" in body
            ? (body.error?.message ?? "保存失败")
            : response.status === 401
              ? "工作台未登录或登录已失效"
              : "保存失败",
      };
    }
    const data = body && "data" in body ? body.data : undefined;
    const jobId = data?.job?.id;
    if (!jobId) {
      return { ok: false, status: 502, code: "bad_response", message: "工作台没有返回岗位编号" };
    }

    let analyzed = false;
    if (intent === "analyze") {
      const analyzeRes = await fetch(`${origin}/api/jobs/${jobId}/analyze`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jdRevision: data?.job?.jdRevision ?? 1 }),
      });
      analyzed = analyzeRes.ok;
    }

    return {
      ok: true,
      jobId,
      duplicate: Boolean(data?.duplicate),
      jdChanged: Boolean(data?.jdChanged),
      similarCount: data?.similar?.length ?? 0,
      analyzed,
    };
  } catch {
    return { ok: false, status: 0, code: "network", message: "连不上工作台。请确认地址已打开，或改用手动粘贴。" };
  }
}

async function saveViaOpenWorkbench(origin: string, job: HandoffJobPayload): Promise<SaveJobResponse | null> {
  const tabs = await chrome.tabs.query({ url: `${origin}/*` });
  for (const tab of tabs) {
    if (!tab.id) continue;
    try {
      const pageResult = (await chrome.tabs.sendMessage(tab.id, { type: "PAGE_SAVE_JOB", job })) as
        | { status: number; body: { data?: { job?: { id: string; jdRevision: number }; duplicate?: boolean; jdChanged?: boolean; similar?: unknown[] }; error?: { code?: string; message?: string } } | null }
        | undefined;
      if (!pageResult) continue;
      if (pageResult.status === 401) {
        return { ok: false, status: 401, code: "unauthorized", message: "工作台未登录或登录已失效" };
      }
      const jobId = pageResult.body?.data?.job?.id;
      if (pageResult.status >= 200 && pageResult.status < 300 && jobId) {
        return {
          ok: true,
          jobId,
          duplicate: Boolean(pageResult.body?.data?.duplicate),
          jdChanged: Boolean(pageResult.body?.data?.jdChanged),
          similarCount: pageResult.body?.data?.similar?.length ?? 0,
          analyzed: false,
        };
      }
    } catch {
      // 这个标签页可能还没注入桥接脚本，继续试下一个。
    }
  }
  return null;
}

async function createAndOpenHandoff(intent: HandoffIntent, job: HandoffJobPayload) {
  const origin = await readWorkbenchOrigin();
  const record = createHandoffRecord(intent, job);
  handoffMemory.set(record.id, record);
  await chrome.storage.session.set({ [`handoff:${record.id}`]: record });
  // 地址里只放一次性编号，岗位正文留在插件会话存储里。
  // 未登录时服务端跳转会丢掉地址片段，所以把一次性编号放进登录页查询参数。
  await chrome.tabs.create({ url: `${origin}/login?handoff=${record.id}` });
  return { ok: true, id: record.id };
}

async function peekHandoff(id: string, sender: chrome.runtime.MessageSender) {
  if (!(await isWorkbenchSender(sender))) {
    return { ok: false, reason: "forbidden", message: "只有工作台页面可以取回暂存岗位" };
  }
  const record = await readRecord(id);
  if (!record) {
    return { ok: false, reason: "missing", message: handoffError("missing") };
  }
  if (record.consumed) {
    return { ok: false, reason: "replayed", message: handoffError("replayed") };
  }
  if (record.expiresAt <= Date.now()) {
    return { ok: false, reason: "expired", message: handoffError("expired") };
  }
  // 先把内容交给工作台核对。只有保存成功后的 ACK 才会删掉暂存，失败时还能重试。
  return { ok: true, intent: record.intent, job: record.job };
}

async function ackHandoff(id: string, sender: chrome.runtime.MessageSender) {
  if (!(await isWorkbenchSender(sender))) {
    return { ok: false, reason: "forbidden" };
  }
  handoffMemory.delete(id);
  await chrome.storage.session.remove(`handoff:${id}`);
  return { ok: true };
}

async function readRecord(id: string): Promise<HandoffRecord | null> {
  const cached = handoffMemory.get(id);
  if (cached) return cached;
  const stored = await chrome.storage.session.get(`handoff:${id}`);
  return (stored[`handoff:${id}`] as HandoffRecord | undefined) ?? null;
}

async function isWorkbenchSender(sender: chrome.runtime.MessageSender): Promise<boolean> {
  const origin = await readWorkbenchOrigin();
  const senderOrigin = sender.origin ?? (sender.url ? new URL(sender.url).origin : "");
  return senderOrigin === origin;
}

function handoffError(reason: "missing" | "expired" | "replayed") {
  if (reason === "expired") return "移交已过期，请回到招聘页重新打开插件。";
  if (reason === "replayed") return "这次移交已经用过，请不要重复提交。";
  return "没有找到待保存的岗位。若刚登录导致地址片段丢失，请从插件重新打开或手动粘贴。";
}
