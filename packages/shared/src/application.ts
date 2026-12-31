import { z } from "zod";
import { resumeSchema } from "./resume";

export const TEMPLATE_VERSION = "a4-v1";

export const versionCreateSchema = z.object({
  draftRevision: z.number().int().positive(),
});

export const resumeVersionSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().min(1),
  versionNo: z.number().int().positive(),
  body: resumeSchema,
  templateVersion: z.string().min(1),
  baseName: z.string().nullable(),
  jdRevision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const applicationWriteSchema = z.object({
  versionId: z.string().min(1),
  appliedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  revision: z.number().int().positive().optional(),
  confirmChange: z.boolean().optional(),
});

export const applicationSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().min(1),
  versionId: z.string().min(1),
  appliedDate: z.string(),
  syncState: z.enum(["pending", "syncing", "synced", "failed", "needs_check", "unconfigured"]),
  notionPageId: z.string().nullable(),
  notionUrl: z.string().nullable(),
  lastErrorCode: z.string().nullable(),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ResumeVersion = z.infer<typeof resumeVersionSchema>;
export type ApplicationRecord = z.infer<typeof applicationSchema>;
export type ApplicationWrite = z.infer<typeof applicationWriteSchema>;
