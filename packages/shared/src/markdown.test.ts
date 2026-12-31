import { describe, expect, it } from "vitest";
import { escapeHtml, previewMarkdownAsText } from "./markdown";

describe("T006 markdown preview", () => {
  it("escapes script tags so uploaded markdown cannot execute HTML", () => {
    const html = escapeHtml(`<script>alert(1)</script><img src=x onerror=alert(1)>`);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
  });

  it("keeps markdown as readable text instead of injecting HTML", () => {
    const preview = previewMarkdownAsText("# 项目\n<script>alert(1)</script>");
    expect(preview).toContain("# 项目");
    expect(preview).toContain("<script>alert(1)</script>");
  });
});
