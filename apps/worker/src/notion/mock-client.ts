import type { NotionCandidate } from "@boring-ai-resume/shared";
import { companyMatchKind } from "./match";
import {
  consumeMockNotionFailure,
  getMockNotionPage,
  listMockNotionPages,
  markMockCompanyFailedOnce,
  recordMockNotionCreate,
  recordMockNotionQuery,
  recordMockNotionUpdate,
  seedMockNotionPage,
  writeMockNotionPage,
} from "./mock-store";
import type { NotionClient, NotionJobPayload, NotionPageRef } from "./types";

export function createMockNotionClient(): NotionClient {
  return {
    async queryByCompany(company, jdUrl) {
      recordMockNotionQuery();
      throwIfNeeded();
      const hits: NotionCandidate[] = [];
      for (const page of listMockNotionPages()) {
        const kind = companyMatchKind(page.company, company);
        const urlHit = Boolean(jdUrl && page.jdUrl && page.jdUrl === jdUrl);
        if (!kind && !urlHit) continue;
        hits.push({
          pageId: page.pageId,
          url: page.url,
          company: page.company,
          title: page.title,
          status: page.status,
          jdUrl: page.jdUrl,
          match: kind ?? "url",
        });
      }
      return hits;
    },

    async getPage(pageId) {
      const page = getMockNotionPage(pageId);
      if (!page) return null;
      return {
        pageId: page.pageId,
        url: page.url,
        company: page.company,
        title: page.title,
        status: page.status,
        jdUrl: page.jdUrl,
        match: "exact",
      };
    },

    async createPage(payload) {
      throwIfNeeded();
      recordMockNotionCreate();
      const page = seedMockNotionPage({
        company: payload.company,
        title: payload.title,
        status: "已投",
        jdUrl: payload.sourceUrl,
        appliedDate: payload.appliedDate,
        salary: payload.salary,
        channel: payload.source,
        managedSummary: summaryText(payload),
        notes: "",
      });
      return { pageId: page.pageId, url: page.url, blockId: `block-${page.pageId}` };
    },

    async updateMappedFields(pageId, payload, blockId) {
      throwIfNeeded();
      const existing = getMockNotionPage(pageId);
      if (!existing) {
        throw new Error("notion_page_missing");
      }
      recordMockNotionUpdate();
      // 只改投递相关字段和本工具摘要。手写笔记和已经推进的状态保持原样。
      writeMockNotionPage({
        ...existing,
        title: payload.title,
        jdUrl: payload.sourceUrl ?? existing.jdUrl,
        appliedDate: payload.appliedDate,
        salary: payload.salary ?? existing.salary,
        channel: payload.source ?? existing.channel,
        managedSummary: summaryText(payload),
        notes: existing.notes,
        status: existing.status && existing.status !== "未投递" ? existing.status : "已投",
      });
      return { pageId, url: existing.url, blockId: blockId ?? `block-${pageId}` };
    },
  };
}

function summaryText(payload: NotionJobPayload) {
  return `${payload.title} · V${payload.versionNo} · ${payload.snapshotUrl}`;
}

function throwIfNeeded() {
  const failure = consumeMockNotionFailure();
  if (failure === "failed") {
    throw Object.assign(new Error("notion_failed"), { code: "notion_failed" });
  }
  if (failure === "timeout") {
    throw Object.assign(new Error("notion_timeout"), { code: "notion_timeout" });
  }
}

export function mockFailureForCompany(company: string): "failed" | "timeout" | null {
  // 同名失败公司只在第一次同步时报错，重试时应能成功，方便页面走完失败闭环。
  if (company.includes("同步失败")) {
    return markMockCompanyFailedOnce(company) ? "failed" : null;
  }
  if (company.includes("同步超时")) {
    return markMockCompanyFailedOnce(company) ? "timeout" : null;
  }
  return null;
}
