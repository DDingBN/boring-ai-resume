-- 同步 Notion 时要记住本工具写下的摘要区块，以及待用户确认的候选公司记录。
-- 这些字段可空，重复执行前由迁移记录保证不会加两次。

ALTER TABLE applications ADD COLUMN notion_block_id TEXT;
ALTER TABLE applications ADD COLUMN notion_candidates_json TEXT;
ALTER TABLE applications ADD COLUMN sync_message TEXT;
ALTER TABLE applications ADD COLUMN sync_lock_until TEXT;
