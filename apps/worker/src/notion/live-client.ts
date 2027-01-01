import type { NotionCandidate } from "@boring-ai-resume/shared";
import type { Env } from "../env";
import { companyMatchKind } from "./match";
import type { NotionClient, NotionJobPayload, NotionPageRef } from "./types";

const NOTION_API = "https://api.notion.com/v1";

type NotionProperty = {
  type?: string;
  title?: Array<{ plain_text?: string }>;
  rich_text?: Array<{ plain_text?: string }>;
  select?: { name?: string } | null;
  status?: { name?: string } | null;
  url?: string | null;
  date?: { start?: string } | null;
};

type NotionPage = {
  id: string;
  url?: string;
  parent?: { database_id?: string; data_source_id?: string };
  properties?: Record<string, NotionProperty>;
};

export function createLiveNotionClient(env: Env): NotionClient {
  const token = env.NOTION_TOKEN ?? "";
  const version = env.NOTION_VERSION ?? (env.NOTION_DATA_SOURCE_ID ? "2025-09-03" : "2022-06-28");
  const dataSourceId = env.NOTION_DATA_SOURCE_ID?.trim() || "";
  const databaseId = env.NOTION_DATABASE_ID?.trim() || "";

  async function notionFetch(path: string, init: RequestInit = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(`${NOTION_API}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": version,
          "Content-Type": "application/json",
          ...(init.headers ?? {}),
        },
      });
      if (response.status === 504 || response.status === 502) {
        throw Object.assign(new Error("notion_timeout"), { code: "notion_timeout" });
      }
      if (!response.ok) {
        throw Object.assign(new Error("notion_failed"), { code: "notion_failed", status: response.status });
      }
      return response.json() as Promise<Record<string, unknown>>;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw Object.assign(new Error("notion_timeout"), { code: "notion_timeout" });
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async queryByCompany(company, jdUrl) {
      const filter = {
        or: [
          { property: "公司", title: { contains: company } },
          ...(jdUrl ? [{ property: "JD链接", url: { equals: jdUrl } }] : []),
        ],
      };
      const path = dataSourceId
        ? `/data_sources/${dataSourceId}/query`
        : `/databases/${databaseId}/query`;
      const body = (await notionFetch(path, {
        method: "POST",
        body: JSON.stringify({ filter, page_size: 20 }),
      })) as { results?: NotionPage[] };
      const hits: NotionCandidate[] = [];
      for (const page of body.results ?? []) {
        const candidate = toCandidate(page, company);
        if (candidate) hits.push(candidate);
      }
      return hits;
    },

    async getPage(pageId) {
      const page = (await notionFetch(`/pages/${pageId}`)) as NotionPage;
      if (!belongsToTarget(page, dataSourceId, databaseId)) return null;
      return toCandidate(page, readTitle(page) ?? "");
    },

    async createPage(payload) {
      const parent = dataSourceId ? { data_source_id: dataSourceId } : { database_id: databaseId };
      const created = (await notionFetch("/pages", {
        method: "POST",
        body: JSON.stringify({
          parent,
          properties: buildProperties(payload, true),
          children: [summaryBlock(payload)],
        }),
      })) as NotionPage;
      return { pageId: created.id, url: created.url ?? `https://www.notion.so/${created.id.replace(/-/g, "")}`, blockId: null };
    },

    async updateMappedFields(pageId, payload, blockId) {
      const current = (await notionFetch(`/pages/${pageId}`)) as NotionPage;
      if (!belongsToTarget(current, dataSourceId, databaseId)) {
        throw Object.assign(new Error("notion_page_mismatch"), { code: "notion_page_mismatch" });
      }
      // 更新时不改状态，避免把面试中的记录退回“已投”。
      await notionFetch(`/pages/${pageId}`, {
        method: "PATCH",
        body: JSON.stringify({ properties: buildProperties(payload, false) }),
      });
      if (blockId) {
        await notionFetch(`/blocks/${blockId}`, {
          method: "PATCH",
          body: JSON.stringify({
            paragraph: { rich_text: [{ type: "text", text: { content: summaryLine(payload) } }] },
          }),
        }).catch(() => undefined);
      }
      return {
        pageId,
        url: current.url ?? `https://www.notion.so/${pageId.replace(/-/g, "")}`,
        blockId,
      };
    },
  };
}

function belongsToTarget(page: NotionPage, dataSourceId: string, databaseId: string) {
  const parentSource = page.parent?.data_source_id?.replace(/-/g, "");
  const parentDb = page.parent?.database_id?.replace(/-/g, "");
  if (dataSourceId && parentSource === dataSourceId.replace(/-/g, "")) return true;
  if (databaseId && parentDb === databaseId.replace(/-/g, "")) return true;
  return false;
}

function toCandidate(page: NotionPage, company: string): NotionCandidate | null {
  const pageCompany = readTitle(page);
  if (!pageCompany) return null;
  const kind = companyMatchKind(pageCompany, company);
  const jdUrl = page.properties?.["JD链接"]?.url ?? null;
  return {
    pageId: page.id,
    url: page.url ?? null,
    company: pageCompany,
    title: readText(page.properties?.["岗位"]) ?? readSelect(page.properties?.["岗位"]),
    status: page.properties?.["状态"]?.status?.name ?? page.properties?.["状态"]?.select?.name ?? null,
    jdUrl,
    match: kind ?? "url",
  };
}

function readTitle(page: NotionPage): string | null {
  const props = page.properties ?? {};
  for (const value of Object.values(props)) {
    if (value.type === "title" || value.title) {
      const text = value.title?.map((item) => item.plain_text ?? "").join("").trim();
      if (text) return text;
    }
  }
  return null;
}

function readText(property?: NotionProperty): string | null {
  const text = property?.rich_text?.map((item) => item.plain_text ?? "").join("").trim();
  return text || null;
}

function readSelect(property?: NotionProperty): string | null {
  return property?.select?.name ?? null;
}

function buildProperties(payload: NotionJobPayload, isCreate: boolean) {
  const properties: Record<string, unknown> = {
    公司: { title: [{ type: "text", text: { content: payload.company } }] },
  };
  if (payload.salary) {
    properties["薪资"] = { rich_text: [{ type: "text", text: { content: payload.salary } }] };
  }
  if (payload.sourceUrl) {
    properties["JD链接"] = { url: payload.sourceUrl };
  }
  properties["投递日期"] = { date: { start: payload.appliedDate } };
  if (isCreate) {
    properties["状态"] = { status: { name: "已投" } };
  }
  return properties;
}

function summaryLine(payload: NotionJobPayload) {
  const analysis = payload.analysisSummary ? ` ${payload.analysisSummary}` : "";
  return `岗位：${payload.title} · 版本 V${payload.versionNo} · 快照 ${payload.snapshotUrl}${analysis}`;
}

function summaryBlock(payload: NotionJobPayload) {
  return {
    object: "block",
    type: "paragraph",
    paragraph: { rich_text: [{ type: "text", text: { content: summaryLine(payload) } }] },
  };
}

export function isNotionConfigured(env: Env): boolean {
  const mode = (env.NOTION_MODE ?? "").trim();
  if (mode === "mock") return true;
  if (mode === "unconfigured") return false;
  return Boolean(env.NOTION_TOKEN && (env.NOTION_DATA_SOURCE_ID || env.NOTION_DATABASE_ID));
}

export function resolveNotionMode(env: Env): "mock" | "live" | "unconfigured" {
  const mode = (env.NOTION_MODE ?? "").trim();
  if (mode === "mock") return "mock";
  if (mode === "unconfigured") return "unconfigured";
  if (env.NOTION_TOKEN && (env.NOTION_DATA_SOURCE_ID || env.NOTION_DATABASE_ID)) return "live";
  return "unconfigured";
}
