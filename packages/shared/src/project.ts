import { z } from "zod";
import { MAX_PROJECT_MD_BYTES, utf8ByteLength } from "./import-text";

export const projectCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  companyId: z.string().trim().min(1).max(80).nullable().optional(),
  markdown: z
    .string()
    .min(1)
    .refine((value) => utf8ByteLength(value) <= MAX_PROJECT_MD_BYTES, { message: "项目 Markdown 超过 128 KB" }),
});

export const projectPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  companyId: z.string().trim().min(1).max(80).nullable().optional(),
  markdown: z
    .string()
    .min(1)
    .refine((value) => utf8ByteLength(value) <= MAX_PROJECT_MD_BYTES, { message: "项目 Markdown 超过 128 KB" })
    .optional(),
  enabled: z.boolean().optional(),
  /** 启用前必须由本人确认贡献，避免未核对材料进入生成。 */
  confirmContribution: z.boolean().optional(),
  revision: z.number().int().positive(),
});

export const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  companyId: z.string().nullable(),
  markdown: z.string(),
  enabled: z.boolean(),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Project = z.infer<typeof projectSchema>;
export type ProjectCreate = z.infer<typeof projectCreateSchema>;
export type ProjectPatch = z.infer<typeof projectPatchSchema>;
