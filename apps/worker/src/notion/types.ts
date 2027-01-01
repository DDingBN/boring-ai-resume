import type { NotionCandidate } from "@boring-ai-resume/shared";

export type NotionJobPayload = {
  company: string;
  title: string;
  salary: string | null;
  source: string | null;
  sourceUrl: string | null;
  appliedDate: string;
  versionNo: number;
  snapshotUrl: string;
  analysisSummary: string | null;
};

export type NotionPageRef = {
  pageId: string;
  url: string;
  blockId: string | null;
};

export type NotionClient = {
  queryByCompany(company: string, jdUrl?: string | null): Promise<NotionCandidate[]>;
  getPage(pageId: string): Promise<NotionCandidate | null>;
  createPage(payload: NotionJobPayload): Promise<NotionPageRef>;
  updateMappedFields(pageId: string, payload: NotionJobPayload, blockId: string | null): Promise<NotionPageRef>;
};
