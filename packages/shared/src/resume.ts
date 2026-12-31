import { z } from "zod";

/** 简历里每一条可排序文字都有稳定 ID，后续审核按 ID 定位，不靠数组下标。 */
export const resumeRowSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
});

export const resumeSectionSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  role: z.string().optional(),
  period: z.string().optional(),
  bullets: z.array(resumeRowSchema),
});

export const resumeSchema = z.object({
  schemaVersion: z.literal(1),
  basics: z.object({
    name: z.string(),
    phone: z.string().optional(),
    email: z.string().optional(),
    city: z.string().optional(),
    links: z.array(z.string()).optional(),
  }),
  targetRole: z.string().optional(),
  summary: z.string(),
  skills: z.array(resumeRowSchema),
  education: z.array(resumeSectionSchema),
  work: z.array(resumeSectionSchema),
  projects: z.array(resumeSectionSchema),
  pageTarget: z.union([z.literal(1), z.literal(2)]),
});

export type Resume = z.infer<typeof resumeSchema>;

export const analysisSchema = z.object({
  duties: z.array(z.string()),
  required: z.array(z.string()),
  preferred: z.array(z.string()),
});

export type Analysis = z.infer<typeof analysisSchema>;

export const evidenceSchema = z.object({
  sourceId: z.string().min(1),
  quote: z.string().min(1),
});

export const changeSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("rewrite"), targetId: z.string().min(1), after: z.string() }),
  z.object({ op: z.literal("replaceProject"), targetId: z.string().min(1), project: resumeSectionSchema }),
  z.object({ op: z.literal("orderProjects"), ids: z.array(z.string().min(1)) }),
]);

export const suggestionSchema = z
  .object({
    id: z.string().min(1).optional(),
    change: changeSchema,
    reason: z.string().min(1),
    evidence: z.array(evidenceSchema).min(1),
  })
  .strict();

export const tailorResultSchema = z
  .object({
    suggestions: z.array(suggestionSchema),
  })
  .strict();

export const resumeRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  body: resumeSchema,
  isDefault: z.boolean(),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const resumeCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  body: resumeSchema,
  isDefault: z.boolean().optional(),
  copyFromId: z.string().min(1).optional(),
});

export const resumePatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  body: resumeSchema.optional(),
  isDefault: z.boolean().optional(),
  revision: z.number().int().positive(),
});

export const resumeParseSchema = z.object({
  text: z.string().min(1).max(200_000),
  source: z.enum(["text", "json", "md", "pdf", "docx", "paste"]).optional(),
});

export const resumeGenerateSchema = z.object({
  targetRole: z.string().trim().max(200).optional(),
  pageTarget: z.union([z.literal(1), z.literal(2)]).optional(),
  focus: z.string().trim().max(500).optional(),
  includeIds: z.array(z.string().min(1)).optional(),
  excludeIds: z.array(z.string().min(1)).optional(),
});

export const resumeDraftSchema = z.object({
  saved: z.literal(false),
  resume: resumeSchema,
  contacts: z
    .object({
      name: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      city: z.string().optional(),
      links: z.array(z.string()).optional(),
    })
    .optional(),
});

export type ResumeRecord = z.infer<typeof resumeRecordSchema>;
export type ResumeCreate = z.infer<typeof resumeCreateSchema>;
export type ResumePatch = z.infer<typeof resumePatchSchema>;
export type ResumeDraft = z.infer<typeof resumeDraftSchema>;
