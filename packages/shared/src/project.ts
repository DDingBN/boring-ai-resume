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
  /** 旧客户端可能仍传这个字段。工作台已改为直接切换启用，服务端忽略即可。 */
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
