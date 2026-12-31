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

export const applications = sqliteTable("applications", {
  id: text("id").primaryKey(),
  jobId: text("job_id").notNull(),
  versionId: text("version_id").notNull(),
  appliedDate: text("applied_date").notNull(),
  syncState: text("sync_state").notNull(),
  notionPageId: text("notion_page_id"),
  notionUrl: text("notion_url"),
  lastErrorCode: text("last_error_code"),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
