import { ref } from "vue";
import type { Job, ResumeRecord } from "@boring-ai-resume/shared";
import { api } from "./api";

/** 侧栏角标和默认母版跟当前列表走，分析、导出、投递后一起刷新。 */
export const workspaceJobs = ref<Job[]>([]);
export const workspaceResumes = ref<ResumeRecord[]>([]);

export async function refreshWorkspace() {
  const [jobs, resumes] = await Promise.all([api<Job[]>("/api/jobs"), api<ResumeRecord[]>("/api/resumes")]);
  workspaceJobs.value = jobs;
  workspaceResumes.value = resumes;
}
