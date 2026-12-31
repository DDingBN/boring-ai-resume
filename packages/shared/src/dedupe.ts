/**
 * 判断两条收藏是不是同一个岗位。
 * 有可靠职位 ID 或职位详情链接时才能自动复用旧记录；
 * 只有公司名和岗位名相似时，只提示，不合并。
 */

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "lid",
  "sessionid",
  "session_id",
  "pk",
  "ca",
  "from",
  "ka",
  "track",
  "spm",
  "sid",
  "refer",
  "referrer",
]);

const LIST_PATH_HINTS = [
  "/web/geek/job",
  "/web/geek/jobs",
  "/job_detail/$",
  "/jobs/search",
  "/sou/",
];

export type DedupeInput = {
  source?: string | null;
  sourceUrl?: string | null;
  sourceJobId?: string | null;
};

export function computeDedupeKey(input: DedupeInput): string | null {
  const source = normalizeSource(input.source, input.sourceUrl);
  const explicitId = input.sourceJobId?.trim();

  // 调用方如果已经拿到站点职位 ID，优先用它，避免链接参数干扰。
  if (explicitId && source) {
    return `${source}:id:${explicitId}`;
  }

  const url = parseHttpUrl(input.sourceUrl);
  if (!url) {
    return null;
  }

  // 招聘列表页不能代表某一个岗位，不能拿来当去重键。
  if (isJobListUrl(url)) {
    return null;
  }

  const bossId = extractBossJobId(url);
  if (bossId) {
    return `boss:id:${bossId}`;
  }

  const canonical = canonicalizeJobUrl(url);
  if (!canonical) {
    return null;
  }
  return `url:${canonical}`;
}

export function isReliableJobIdentity(input: DedupeInput): boolean {
  return computeDedupeKey(input) !== null;
}

function normalizeSource(source?: string | null, sourceUrl?: string | null): string | null {
  const raw = source?.trim().toLowerCase();
  if (raw) {
    if (raw.includes("boss") || raw.includes("zhipin")) {
      return "boss";
    }
    return raw.replace(/[^a-z0-9_-]+/g, "-");
  }
  const url = parseHttpUrl(sourceUrl);
  if (url && (url.hostname.includes("zhipin.com") || url.hostname.includes("boss"))) {
    return "boss";
  }
  if (url) {
    return url.hostname.replace(/^www\./, "");
  }
  return null;
}

function parseHttpUrl(value?: string | null): URL | null {
  if (!value?.trim()) {
    return null;
  }
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function isJobListUrl(url: URL): boolean {
  const path = url.pathname.toLowerCase();
  if (LIST_PATH_HINTS.some((hint) => path.includes(hint.replace("$", "")))) {
    // /job_detail/ 后面没有 ID 时视为列表或无效详情。
    if (path.includes("/job_detail")) {
      return extractBossJobId(url) === null;
    }
    return true;
  }
  if (path === "/" || path === "") {
    return true;
  }
  return false;
}

function extractBossJobId(url: URL): string | null {
  if (!url.hostname.includes("zhipin.com") && !url.hostname.includes("boss")) {
    const fromQuery = url.searchParams.get("jobId") ?? url.searchParams.get("job_id");
    return fromQuery?.trim() || null;
  }
  const match = url.pathname.match(/\/job_detail\/([^/.]+)/i);
  if (match?.[1]) {
    return match[1];
  }
  const fromQuery = url.searchParams.get("jobId") ?? url.searchParams.get("encryptJobId");
  return fromQuery?.trim() || null;
}

function canonicalizeJobUrl(url: URL): string | null {
  const cleaned = new URL(url.toString());
  cleaned.hash = "";
  const kept = new URLSearchParams();
  for (const [key, value] of cleaned.searchParams.entries()) {
    if (!TRACKING_PARAMS.has(key.toLowerCase())) {
      kept.append(key, value);
    }
  }
  cleaned.search = kept.toString();
  const path = cleaned.pathname.replace(/\/+$/, "") || "/";
  if (path === "/") {
    return null;
  }
  return `${cleaned.protocol}//${cleaned.hostname.toLowerCase()}${path}${cleaned.search ? `?${cleaned.search}` : ""}`;
}
