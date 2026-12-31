import { z } from "zod";

/** 接口失败时统一用这个形状，前端按 code 处理，不解析 HTML 错误页。 */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.string().min(1),
  }),
});

export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

export const apiSuccessSchema = <T extends z.ZodType>(data: T) =>
  z.object({ data });
