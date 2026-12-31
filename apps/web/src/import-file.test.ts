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

  it("rejects a corrupt json resume instead of treating it as plain text", async () => {
    const file = makeTextFile("broken.json", "{ this is not json", "application/json");
    const result = await extractResumeFile(file);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe("JSON 文件格式损坏，无法解析");
    }
  });

  it("extracts text from a simple text PDF", async () => {
    const pdf = makeTextFile(
      "resume.pdf",
      `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length 55 >>
stream
BT /F1 18 Tf 20 80 Td (Order list resume) Tj ET
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
trailer
<< /Size 6 /Root 1 0 R >>
%%EOF
`,
      "application/pdf",
    );
    const result = await extractResumeFile(pdf);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.kind).toBe("pdf");
      expect(result.text).toContain("Order list resume");
    }
  });
});
