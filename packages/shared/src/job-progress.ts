/** 岗位走到哪一步，只根据现有记录推算，不往数据库加 status 字段。 */
export const JOB_PROGRESS_STATUSES = [
  "applied",
  "exported",
  "reviewing",
  "ready_to_export",
  "analyzed",
  "analysis_stale",
  "pending_analysis",
] as const;

export type JobProgressStatus = (typeof JOB_PROGRESS_STATUSES)[number];

export type JobProgressInput = {
  hasApplication: boolean;
  latestVersionNo: number | null;
  hasDraft: boolean;
  pendingSuggestionCount: number;
  hasAnalysis: boolean;
  analysisStale: boolean;
};

/** 按最远一步显示。命中一条就停，后面的状态不再看。 */
export function deriveJobProgressStatus(input: JobProgressInput): JobProgressStatus {
  if (input.hasApplication) return "applied";
  if (input.latestVersionNo != null) return "exported";
  if (input.hasDraft && input.pendingSuggestionCount > 0) return "reviewing";
  if (input.hasDraft && input.pendingSuggestionCount === 0) return "ready_to_export";
  if (input.hasAnalysis && !input.analysisStale) return "analyzed";
  if (input.hasAnalysis && input.analysisStale) return "analysis_stale";
  return "pending_analysis";
}

/** 待处理条数：没有决定，或决定仍是 pending，都算还没审。 */
export function countDraftSuggestions(
  suggestions: Array<{ id: string }> | null | undefined,
  decisions: Record<string, { state?: string }> | null | undefined,
): { pendingSuggestionCount: number; suggestionCount: number } {
  if (!suggestions) {
    return { pendingSuggestionCount: 0, suggestionCount: 0 };
  }
  let pendingSuggestionCount = 0;
  for (const suggestion of suggestions) {
    const decision = decisions?.[suggestion.id];
    if (!decision || decision.state === "pending") {
      pendingSuggestionCount += 1;
    }
  }
  return { pendingSuggestionCount, suggestionCount: suggestions.length };
}

export function jobProgressLabel(
  status: JobProgressStatus,
  versions: { latestVersionNo: number | null; applicationVersionNo: number | null },
): string {
  if (status === "applied") {
    return versions.applicationVersionNo != null ? `已投递 · V${versions.applicationVersionNo}` : "已投递";
  }
  if (status === "exported") {
    return versions.latestVersionNo != null ? `已导出 · V${versions.latestVersionNo}` : "已导出";
  }
  return {
    reviewing: "审核中",
    ready_to_export: "待导出",
    analyzed: "已分析",
    analysis_stale: "摘要过期",
    pending_analysis: "待分析",
  }[status];
}

/** 五步条：收藏 → 分析 → 定制审核 → 导出 → 已投递。 */
export function jobProgressStep(status: JobProgressStatus): 1 | 2 | 3 | 4 | 5 {
  if (status === "applied") return 5;
  if (status === "exported") return 4;
  if (status === "reviewing" || status === "ready_to_export") return 3;
  if (status === "analyzed") return 2;
  return 1;
}

/** 至少一份母版，并且至少有一个摘要还没过期的已分析岗位，引导才消失。 */
export function shouldShowOnboarding(
  resumeCount: number,
  jobs: Array<{ analysis: unknown; analysisStale: boolean }>,
): boolean {
  const hasMaster = resumeCount >= 1;
  const hasFreshAnalysis = jobs.some((job) => Boolean(job.analysis) && !job.analysisStale);
  return !(hasMaster && hasFreshAnalysis);
}
