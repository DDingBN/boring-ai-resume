import { z } from "zod";
import { analysisSchema } from "./resume";
import { isHttpUrl } from "./validate";

const optionalText = z.string().trim().max(500).optional();

/** 来源链接可空；一旦填写，就必须是 http 或 https 网页地址。 */
const optionalHttpUrl = z.preprocess((value) => {
  if (typeof value !== "string") {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}, z.string().max(2000).refine(isHttpUrl, { message: "来源链接必须是 http 或 https 地址" }).optional());

/** 手动粘贴或插件移交时的岗位输入。正文必填，来源链接可空。 */
export const jobCreateSchema = z.object({
  company: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  jdText: z.string().trim().min(1).max(100_000),
  source: optionalText,
  sourceUrl: optionalHttpUrl,
  sourceJobId: z.string().trim().max(200).optional(),
  salary: optionalText,
  city: optionalText,
});

export const jobPatchSchema = z.object({
  company: z.string().trim().min(1).max(200).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  jdText: z.string().trim().min(1).max(100_000).optional(),
  source: optionalText,
  sourceUrl: optionalHttpUrl,
  salary: optionalText,
  city: optionalText,
  revision: z.number().int().positive(),
  /** 正文有变化时必须由用户明确确认，避免悄悄覆盖旧 JD。 */
  confirmJdUpdate: z.boolean().optional(),
});

export const jobSchema = z.object({
  id: z.string().min(1),
  company: z.string(),
  title: z.string(),
  jdText: z.string(),
  source: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  dedupeKey: z.string().nullable(),
  salary: z.string().nullable(),
  city: z.string().nullable(),
  jdRevision: z.number().int().positive(),
  analysis: analysisSchema.nullable(),
  analysisRevision: z.number().int().nullable(),
  analysisStale: z.boolean(),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
  appliedDate: z.string().nullable(),
  hasDraft: z.boolean(),
});

export const jobAnalyzeSchema = z.object({
  jdRevision: z.number().int().positive(),
  force: z.boolean().optional(),
});

export const jobSaveResultSchema = z.object({
  job: jobSchema,
  duplicate: z.boolean(),
  jdChanged: z.boolean(),
  similar: z.array(jobSchema),
});

export type JobCreate = z.infer<typeof jobCreateSchema>;
export type JobPatch = z.infer<typeof jobPatchSchema>;
export type Job = z.infer<typeof jobSchema>;
export type JobSaveResult = z.infer<typeof jobSaveResultSchema>;
export type JobAnalyze = z.infer<typeof jobAnalyzeSchema>;
