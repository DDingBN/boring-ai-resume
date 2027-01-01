/**
 * 从当前打开的招聘页里读出岗位信息。
 * 这一步只看用户已经打开的页面，不会自己去翻页或请求招聘网站。
 */

import { parseHTML } from "linkedom";
import { computeDedupeKey } from "./dedupe";

export type ExtractedJobFields = {
  company: string;
  title: string;
  salary: string;
  city: string;
  sourceUrl: string;
  sourceJobId: string;
  jdText: string;
  source: string;
};

export type JobExtractResult =
  | {
      ok: true;
      kind: "boss" | "generic";
      job: ExtractedJobFields;
      dedupeKey: string | null;
      missingJd: boolean;
      warnings: string[];
    }
  | {
      ok: false;
      reason: "not_job_page" | "empty_page";
      message: string;
    };

const BOSS_HOST = /(?:^|\.)zhipin\.com$/i;
const CITY_HINT =
  /(北京|上海|广州|深圳|杭州|成都|武汉|南京|西安|苏州|天津|重庆|长沙|郑州|青岛|厦门|合肥|福州|济南|大连|宁波|无锡|珠海|东莞|佛山|昆明|沈阳|哈尔滨|长春|石家庄|南昌|贵阳|南宁|海口|兰州|银川|西宁|乌鲁木齐|呼和浩特|拉萨|香港|澳门|台北)/;

export function extractJobFromHtml(html: string, pageUrl: string): JobExtractResult {
  // 测试和弹窗都走同一套读取逻辑。Node 里没有浏览器文档，所以先把 HTML 解析成可查询的页面。
  const { document } = parseHTML(html);
  return extractJobFromDocument(document as unknown as Document, pageUrl);
}

export function extractJobFromDocument(doc: Document, pageUrl: string): JobExtractResult {
  const url = parsePageUrl(pageUrl);
  if (!url) {
    return { ok: false, reason: "not_job_page", message: "当前页面地址无效，请改用手动粘贴 JD。" };
  }

  if (isBossHost(url.hostname)) {
    return extractBossJob(doc, url);
  }

  return extractGenericJob(doc, url);
}

function extractBossJob(doc: Document, url: URL): JobExtractResult {
  const selected = readSelectedBossCard(doc);
  const detailRoot = findBossDetailRoot(doc);
  const jobId = extractBossJobId(url) || selected?.jobId || "";
  const looksLikeDetail = Boolean(extractBossJobId(url) || detailRoot || selected);

  // 搜索列表页如果还没点开某一条详情，不能把整页当成一个岗位。
  if (!looksLikeDetail) {
    return {
      ok: false,
      reason: "not_job_page",
      message: "当前不是 BOSS 直聘职位详情页。请打开具体岗位后再点插件，或改用手动粘贴。",
    };
  }

  // 详情区和侧栏公司信息经常不在同一个容器里，所以字段统一从整页读取。
  const title =
    textOf(doc, ["h1.job-name", ".job-detail-header h1", ".job-banner h1", ".info-primary .name h1", "h1"]) ||
    selected?.title ||
    "";
  const company =
    textOf(doc, [
      ".job-detail-company .company-name",
      ".sider-company .company-info a",
      ".company-info a",
      ".company-name",
      "a[ka='job-detail-company_custompage']",
    ]) || "";
  const salary = textOf(doc, [".salary", ".job-salary", ".job-banner .salary"]) || "";
  const city = readBossCity(doc) || "";
  const jdText = readBossJd(doc);
  const sourceUrl = canonicalBossUrl(url, jobId);
  const warnings: string[] = [];
  const missingJd = jdText.trim() === "";
  if (missingJd) {
    warnings.push("没有读到职位正文，请手动粘贴 JD 后再收藏。");
  }
  if (!company) warnings.push("没有读到公司名，请核对后再提交。");
  if (!title) warnings.push("没有读到岗位名，请核对后再提交。");

  if (!title && !company && missingJd) {
    return {
      ok: false,
      reason: "empty_page",
      message: "页面结构可能已变化，没有抓到岗位内容。请手动粘贴 JD。",
    };
  }

  const job: ExtractedJobFields = {
    company,
    title,
    salary,
    city,
    sourceUrl,
    sourceJobId: jobId,
    jdText,
    source: "BOSS 直聘",
  };

  return {
    ok: true,
    kind: "boss",
    job,
    dedupeKey: computeDedupeKey({
      source: job.source,
      sourceUrl: job.sourceUrl,
      sourceJobId: job.sourceJobId || undefined,
    }),
    missingJd,
    warnings,
  };
}

function extractGenericJob(doc: Document, url: URL): JobExtractResult {
  const main = doc.querySelector("main, article, [role='main']");
  const text = cleanText(main?.textContent ?? doc.body?.textContent ?? "");
  if (!text) {
    return { ok: false, reason: "empty_page", message: "当前页没有可读正文。请打开职位页，或手动粘贴 JD。" };
  }

  // 其他网站只尽力读取当前可见正文，不保证字段完整。
  const title = cleanText(doc.querySelector("h1")?.textContent ?? doc.title ?? "");
  const looksLikeJob =
    text.length >= 80 && /职位描述|岗位职责|任职要求|工作职责|job description/i.test(`${title} ${text}`);
  if (!looksLikeJob) {
    return {
      ok: false,
      reason: "not_job_page",
      message: "当前页看起来不是职位详情。请打开岗位页后重试，或手动粘贴 JD。",
    };
  }

  const job: ExtractedJobFields = {
    company: "",
    title,
    salary: "",
    city: "",
    sourceUrl: url.toString(),
    sourceJobId: "",
    jdText: text,
    source: url.hostname.replace(/^www\./, ""),
  };
  return {
    ok: true,
    kind: "generic",
    job,
    dedupeKey: computeDedupeKey({ source: job.source, sourceUrl: job.sourceUrl }),
    missingJd: false,
    warnings: ["当前不是 BOSS 直聘职位页，只读取了可见正文。请核对公司、岗位和 JD 后再收藏。"],
  };
}

function findBossDetailRoot(doc: Document): ParentNode | null {
  return (
    doc.querySelector(".job-detail-box") ||
    doc.querySelector(".job-detail-container") ||
    doc.querySelector(".job-detail") ||
    doc.querySelector(".job-banner")
  );
}

function readSelectedBossCard(doc: Document): { jobId: string; title: string } | null {
  const selected =
    doc.querySelector(".job-card-wrapper.active, .job-card-wrapper.selected, .job-card-wrapper.cur") ||
    doc.querySelector("[class*='job-card'][class*='active']");
  if (!selected) return null;
  const link = selected.querySelector("a[href*='job_detail'], a[data-jobid]") ?? selected;
  const href = link.getAttribute("href") ?? "";
  const jobId =
    link.getAttribute("data-jobid") ||
    selected.getAttribute("data-jobid") ||
    href.match(/\/job_detail\/([^/.]+)/i)?.[1] ||
    "";
  return { jobId, title: cleanText(selected.textContent ?? "") };
}

function readBossCity(scope: ParentNode): string {
  const explicit = textOf(scope, [".job-area", ".text-city", ".job-location", ".location-address"]);
  if (explicit) return explicit;
  const banner = cleanText(
    (
      scope.querySelector(".job-banner") ??
      scope.querySelector(".info-primary") ??
      scope.querySelector(".job-detail-header") ??
      scope.querySelector("p")
    )?.textContent ?? "",
  );
  const matched = banner.match(CITY_HINT);
  return matched?.[1] ?? "";
}

function readBossJd(scope: ParentNode): string {
  const blocks = [
    ...scope.querySelectorAll(".job-sec-text"),
    ...scope.querySelectorAll(".job-detail-section .job-sec-text"),
    ...scope.querySelectorAll(".job-sec .text"),
  ];
  const texts = blocks.map((node) => cleanText(node.textContent ?? "")).filter(Boolean);
  if (texts.length > 0) {
    return texts.join("\n\n");
  }
  return "";
}

function textOf(scope: ParentNode, selectors: string[]): string {
  for (const selector of selectors) {
    const node = scope.querySelector(selector);
    const text = cleanText(node?.textContent ?? "");
    if (text) return text;
  }
  return "";
}

function extractBossJobId(url: URL): string {
  const fromPath = url.pathname.match(/\/job_detail\/([^/.]+)/i)?.[1];
  if (fromPath) return fromPath;
  return (url.searchParams.get("jobId") || url.searchParams.get("encryptJobId") || "").trim();
}

function canonicalBossUrl(url: URL, jobId: string): string {
  if (jobId) {
    return `https://www.zhipin.com/job_detail/${jobId}.html`;
  }
  const cleaned = new URL(url.toString());
  cleaned.hash = "";
  return cleaned.toString();
}

function isBossHost(hostname: string): boolean {
  return BOSS_HOST.test(hostname) || hostname.includes("zhipin.com");
}

function parsePageUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
