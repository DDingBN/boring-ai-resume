/**
 * 本地和测试用的假 Notion 看板。
 * 只放虚构公司记录，方便覆盖同步成功、候选确认和失败重试，不会访问真实接口。
 */

export type MockNotionPage = {
  pageId: string;
  url: string;
  company: string;
  title: string | null;
  status: string | null;
  jdUrl: string | null;
  notes: string;
  appliedDate: string | null;
  salary: string | null;
  channel: string | null;
  managedSummary: string | null;
};

const pages = new Map<string, MockNotionPage>();
let createCount = 0;
let updateCount = 0;
let queryCount = 0;
let failNext: "failed" | "timeout" | null = null;
const failedOnce = new Set<string>();

export function resetMockNotion() {
  pages.clear();
  createCount = 0;
  updateCount = 0;
  queryCount = 0;
  failNext = null;
  failedOnce.clear();
}

export function markMockCompanyFailedOnce(company: string): boolean {
  if (failedOnce.has(company)) return false;
  failedOnce.add(company);
  return true;
}

export function seedMockNotionPage(input: Partial<MockNotionPage> & { company: string }): MockNotionPage {
  const pageId = input.pageId ?? crypto.randomUUID();
  const page: MockNotionPage = {
    pageId,
    url: input.url ?? `https://notion.example.test/${pageId}`,
    company: input.company,
    title: input.title ?? null,
    status: input.status ?? "未投递",
    jdUrl: input.jdUrl ?? null,
    notes: input.notes ?? "",
    appliedDate: input.appliedDate ?? null,
    salary: input.salary ?? null,
    channel: input.channel ?? null,
    managedSummary: input.managedSummary ?? null,
  };
  pages.set(pageId, page);
  return page;
}

export function listMockNotionPages(): MockNotionPage[] {
  return [...pages.values()];
}

export function getMockNotionPage(pageId: string): MockNotionPage | null {
  return pages.get(pageId) ?? null;
}

export function getMockNotionStats() {
  return { createCount, updateCount, queryCount, pageCount: pages.size };
}

export function setMockNotionFailure(kind: "failed" | "timeout" | null) {
  failNext = kind;
}

export function consumeMockNotionFailure(): "failed" | "timeout" | null {
  const current = failNext;
  failNext = null;
  return current;
}

export function recordMockNotionQuery() {
  queryCount += 1;
}

export function recordMockNotionCreate() {
  createCount += 1;
}

export function recordMockNotionUpdate() {
  updateCount += 1;
}

export function writeMockNotionPage(page: MockNotionPage) {
  pages.set(page.pageId, page);
}
