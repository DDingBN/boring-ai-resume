import type { SuggestionCheck, SuggestionCheckResult } from "./tailor";

/**
 * 核对模型给出的定制建议是否引用了已确认材料。
 * 这里只保留入口，合法空列表和全部无效要分开返回。
 */
export function validateTailorSuggestions(_input: SuggestionCheck): SuggestionCheckResult {
  throw new Error("validateTailorSuggestions 尚未实现");
}
