import type { Resume } from "./resume";
import type { Decision, Suggestion } from "./review";

/**
 * 按用户的审核决定，从母版副本算出当前预览。
 * 这里只声明入口，具体合并规则由后续测试锁定。
 */
export function applyDecisions(
  _base: Resume,
  _suggestions: Suggestion[],
  _decisions: Record<string, Decision>,
): Resume {
  throw new Error("applyDecisions 尚未实现");
}
