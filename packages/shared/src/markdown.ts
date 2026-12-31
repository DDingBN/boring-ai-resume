/** 把任意文本转成可放进 HTML 的安全字符串，避免项目 MD 里的标签被执行。 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** 项目档案默认按纯文本预览，保留原文，不把 Markdown 当 HTML 插入页面。 */
export function previewMarkdownAsText(markdown: string): string {
  return markdown.replaceAll("\r\n", "\n");
}
