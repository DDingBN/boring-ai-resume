import type { Resume } from "@boring-ai-resume/shared";

export function emptyResume(): Resume {
  return {
    schemaVersion: 1,
    basics: { name: "" },
    summary: "",
    skills: [],
    education: [],
    work: [],
    projects: [],
    pageTarget: 1,
  };
}

export function newRowId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
