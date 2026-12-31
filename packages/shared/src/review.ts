import { z } from "zod";
import { changeSchema, evidenceSchema } from "./resume";

/** 审核页保存的建议必须带稳定 ID，决定按这个 ID 对齐。 */
export const storedSuggestionSchema = z
  .object({
    id: z.string().min(1),
    change: changeSchema,
    reason: z.string().min(1),
    evidence: z.array(evidenceSchema).min(1),
  })
  .strict();

export const decisionSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("pending") }),
  z.object({ state: z.literal("accepted") }),
  z.object({ state: z.literal("rejected") }),
  z.object({ state: z.literal("edited"), change: changeSchema }),
]);

export type StoredSuggestion = z.infer<typeof storedSuggestionSchema>;
export type Suggestion = StoredSuggestion;
export type Decision = z.infer<typeof decisionSchema>;
export type Change = z.infer<typeof changeSchema>;
