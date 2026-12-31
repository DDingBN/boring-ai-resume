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
