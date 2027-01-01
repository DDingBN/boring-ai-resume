import { extractJobFromDocument } from "@boring-ai-resume/shared/boss-extract";

export default defineUnlistedScript(() => {
  // 这段脚本不会随页面自动运行，只有用户点开插件后才会被临时注入当前标签。
  const result = extractJobFromDocument(document, location.href);
  (window as unknown as { __BAR_EXTRACT_RESULT__?: unknown }).__BAR_EXTRACT_RESULT__ = result;
});
