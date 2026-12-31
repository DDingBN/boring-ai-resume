import type { JobProgressStatus } from "@boring-ai-resume/shared";

/** 把岗位进度状态对上原型里的颜色 class，列表和详情都走这一份。 */
export function statusPillClass(status: JobProgressStatus): string {
  return {
    pending_analysis: "p-todo",
    analysis_stale: "p-stale",
    analyzed: "p-ready",
    reviewing: "p-review",
    ready_to_export: "p-ready",
    exported: "p-export",
    applied: "p-applied",
  }[status];
}
