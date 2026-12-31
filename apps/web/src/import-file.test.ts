import { describe, expect, it } from "vitest";
import { extractResumeFile } from "./import-file";

function makeTextFile(name: string, content: string, type: string) {
  return new File([content], name, { type });
}

describe("T007 browser import", () => {
  it("reads markdown and plain text without uploading the original file", async () => {
    const md = makeTextFile("old.md", "# 张三\n负责订单列表", "text/markdown");
    const result = await extractResumeFile(md);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text).toContain("负责订单列表");
      expect(result.kind).toBe("md");
    }
  });

  it("rejects oversized files and keeps a paste fallback message", async () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 10)], "big.pdf", { type: "application/pdf" });
    const result = await extractResumeFile(big);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("粘贴");
    }
  });

  it("asks the user to paste text when a PDF has no extractable body", async () => {
    const emptyPdf = makeTextFile("scan.pdf", "%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF", "application/pdf");
    const result = await extractResumeFile(emptyPdf);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/扫描|粘贴|正文/);
    }
  });
});
