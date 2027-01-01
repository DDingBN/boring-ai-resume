import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const profiles = sqliteTable("profiles", {
  id: text("id").primaryKey(),
  basicsJson: text("basics_json").notNull(),
  educationJson: text("education_json").notNull(),
  workJson: text("work_json").notNull(),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    company: text("company").notNull(),
    title: text("title").notNull(),
    jdText: text("jd_text").notNull(),
    source: text("source"),
    sourceUrl: text("source_url"),
    dedupeKey: text("dedupe_key"),
    salary: text("salary"),
    city: text("city"),
    jdRevision: integer("jd_revision").notNull(),
    analysisJson: text("analysis_json"),
    analysisRevision: integer("analysis_revision"),
    analysisToken: text("analysis_token"),
    revision: integer("revision").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("jobs_dedupe_key_unique").on(table.dedupeKey)],
);

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  companyId: text("company_id"),
  markdown: text("markdown").notNull(),
  enabled: integer("enabled").notNull(),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const resumes = sqliteTable("resumes", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  bodyJson: text("body_json").notNull(),
  isDefault: integer("is_default").notNull(),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const drafts = sqliteTable("drafts", {
  id: text("id").primaryKey(),
  jobId: text("job_id").notNull(),
  baseResumeId: text("base_resume_id"),
  baseJson: text("base_json").notNull(),
  jdRevision: integer("jd_revision").notNull(),
  suggestionsJson: text("suggestions_json").notNull(),
  decisionsJson: text("decisions_json").notNull(),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const resumeVersions = sqliteTable("resume_versions", {
  id: text("id").primaryKey(),
  jobId: text("job_id").notNull(),
  versionNo: integer("version_no").notNull(),
  bodyJson: text("body_json").notNull(),
  templateVersion: text("template_version").notNull(),
  baseName: text("base_name"),
  jdRevision: integer("jd_revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const applications = sqliteTable("applications", {
  id: text("id").primaryKey(),
  jobId: text("job_id").notNull(),
  versionId: text("version_id").notNull(),
  appliedDate: text("applied_date").notNull(),
  syncState: text("sync_state").notNull(),
  notionPageId: text("notion_page_id"),
  notionUrl: text("notion_url"),
  lastErrorCode: text("last_error_code"),
  notionBlockId: text("notion_block_id"),
  notionCandidatesJson: text("notion_candidates_json"),
  syncMessage: text("sync_message"),
  syncLockUntil: text("sync_lock_until"),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
