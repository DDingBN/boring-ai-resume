import { z } from "zod";
import { resumeSchema } from "./resume";
import { decisionSchema, storedSuggestionSchema } from "./review";

export const jobTailorSchema = z.object({
  resumeId: z.string().min(1),
  resumeRevision: z.number().int().positive(),
  jdRevision: z.number().int().positive(),
  draftRevision: z.number().int().positive().optional(),
  confirmReplace: z.boolean().optional(),
});

export const tailorSourceSchema = z.object({
  sourceId: z.string().min(1),
  name: z.string(),
  revision: z.number().int().nonnegative(),
  text: z.string(),
});

export const suggestionCheckSchema = z.object({
  resume: resumeSchema,
  sources: z.array(tailorSourceSchema),
  allowedTargetIds: z.array(z.string().min(1)),
  projectSlotIds: z.array(z.string().min(1)),
  rawSuggestions: z.array(z.unknown()),
});

export const suggestionCheckResultSchema = z.object({
  kind: z.enum(["ok", "empty", "all_invalid"]),
  suggestions: z.array(storedSuggestionSchema),
  dropped: z.array(z.object({ reason: z.string() })),
});

export const draftPatchSchema = z.object({
  revision: z.number().int().positive(),
  decisions: z.record(z.string(), decisionSchema),
});

export const draftRecordSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().min(1),
  baseResumeId: z.string().nullable(),
  base: resumeSchema,
  jdRevision: z.number().int().positive(),
  suggestions: z.array(storedSuggestionSchema),
  decisions: z.record(z.string(), decisionSchema),
  preview: resumeSchema,
  notices: z.array(z.string()),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type JobTailor = z.infer<typeof jobTailorSchema>;
export type TailorSource = z.infer<typeof tailorSourceSchema>;
export type SuggestionCheck = z.infer<typeof suggestionCheckSchema>;
export type SuggestionCheckResult = z.infer<typeof suggestionCheckResultSchema>;
export type DraftRecord = z.infer<typeof draftRecordSchema>;
