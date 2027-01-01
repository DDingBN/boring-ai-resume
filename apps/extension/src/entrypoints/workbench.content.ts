import { HANDOFF_MESSAGE_SOURCE, readHandoffIdFromHash } from "@boring-ai-resume/shared";

export default defineContentScript({
  // 只挂在本地工作台。页面自己拿不到插件存储，必须经过这层核对来源后再转发。
  matches: ["http://127.0.0.1/*", "http://localhost/*"],
  runAt: "document_idle",
  main() {
    window.addEventListener("message", (event) => {
      if (event.source !== window) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; type?: string; id?: string } | null;
      if (!data || data.source !== HANDOFF_MESSAGE_SOURCE) return;
      if (data.type !== "HANDOFF_PEEK" && data.type !== "HANDOFF_ACK") return;
      if (!data.id) return;
      void chrome.runtime.sendMessage({ type: data.type, id: data.id }).then((response) => {
        window.postMessage(
          {
            source: HANDOFF_MESSAGE_SOURCE,
            type: `${data.type}_RESULT`,
            id: data.id,
            response,
          },
          window.location.origin,
        );
      });
    });

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== "PAGE_SAVE_JOB" || !message.job) return;
      // 借用工作台自己的登录态发保存请求，插件本身不保存账号密码。
      void fetch("/api/jobs", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(message.job),
      })
        .then(async (response) => {
          const body = await response.json().catch(() => null);
          sendResponse({ status: response.status, body });
        })
        .catch(() => sendResponse({ status: 0, body: null }));
      return true;
    });

    const id = readHandoffIdFromHash(location.hash);
    if (id) {
      window.postMessage(
        { source: HANDOFF_MESSAGE_SOURCE, type: "HANDOFF_READY", id },
        window.location.origin,
      );
    }
  },
});
