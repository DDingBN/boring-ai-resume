-- 初始化业务表。使用 IF NOT EXISTS，重复执行不会清掉已有数据。
-- 时间一律存 UTC ISO 字符串；投递日期另用北京时间自然日。

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  basics_json TEXT NOT NULL,
  education_json TEXT NOT NULL,
  work_json TEXT NOT NULL,
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company_id TEXT,
  markdown TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS resumes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  body_json TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  jd_text TEXT NOT NULL,
  source TEXT,
  source_url TEXT,
  dedupe_key TEXT,
  salary TEXT,
  city TEXT,
  jd_revision INTEGER NOT NULL,
  analysis_json TEXT,
  analysis_revision INTEGER,
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 只有非空去重键才要求唯一。没有可靠职位身份的手动粘贴允许并存。
CREATE UNIQUE INDEX IF NOT EXISTS jobs_dedupe_key_unique
  ON jobs(dedupe_key)
  WHERE dedupe_key IS NOT NULL AND dedupe_key != '';

CREATE TABLE IF NOT EXISTS drafts (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  base_resume_id TEXT,
  base_json TEXT NOT NULL,
  jd_revision INTEGER NOT NULL,
  suggestions_json TEXT NOT NULL,
  decisions_json TEXT NOT NULL,
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS resume_versions (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  version_no INTEGER NOT NULL,
  body_json TEXT NOT NULL,
  template_version TEXT NOT NULL,
  base_name TEXT,
  jd_revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (job_id, version_no)
);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  version_id TEXT NOT NULL,
  applied_date TEXT NOT NULL,
  sync_state TEXT NOT NULL,
  notion_page_id TEXT,
  notion_url TEXT,
  last_error_code TEXT,
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
