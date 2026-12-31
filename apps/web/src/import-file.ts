import {
  classifyExtractedText,
  isAppResumeJson,
  MAX_IMPORT_BYTES,
} from "@boring-ai-resume/shared";

export type ImportKind = "pdf" | "docx" | "md" | "txt" | "json";

export type ImportResult =
  | { ok: true; kind: ImportKind; text: string; jsonResume: boolean }
  | { ok: false; message: string };

function extOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

async function extractPdf(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, disableWorker: typeof window === "undefined" } as never).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  return pages.join("\n");
}

async function extractDocx(file: File): Promise<string> {
  const mammoth = await import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value;
}

/** 原始 PDF/DOCX 只在浏览器里解析，不上传到服务器。失败时提示改用粘贴。 */
export async function extractResumeFile(file: File): Promise<ImportResult> {
  if (file.size > MAX_IMPORT_BYTES) {
    return { ok: false, message: "文件超过 10 MB。请压缩后重试，或直接粘贴简历文本。" };
  }
  const ext = extOf(file.name);
  try {
    let kind: ImportKind = "txt";
    let text = "";
    if (ext === "pdf" || file.type === "application/pdf") {
      kind = "pdf";
      text = await extractPdf(file);
    } else if (ext === "docx") {
      kind = "docx";
      text = await extractDocx(file);
    } else if (ext === "json" || file.type === "application/json") {
      kind = "json";
      text = await file.text();
    } else if (ext === "md" || ext === "markdown") {
      kind = "md";
      text = await file.text();
    } else if (ext === "txt" || file.type.startsWith("text/")) {
      kind = "txt";
      text = await file.text();
    } else {
      return { ok: false, message: "暂不支持这种文件。请改用 PDF、DOCX、Markdown、文本，或直接粘贴。" };
    }

    if (kind === "json" && isAppResumeJson(text)) {
      return { ok: true, kind, text, jsonResume: true };
    }
    const classified = classifyExtractedText(text);
    if (!classified.ok) {
      return {
        ok: false,
        message:
          classified.reason === "empty"
            ? "没有读到正文。如果是扫描件，请改用粘贴文本。"
            : "这份文件像扫描件或正文无法识别。请改用粘贴文本，原始文件仍留在你的电脑上。",
      };
    }
    return { ok: true, kind, text: classified.text, jsonResume: false };
  } catch {
    return { ok: false, message: "文件解析失败。请改用粘贴文本，已有内容不会被覆盖。" };
  }
}
