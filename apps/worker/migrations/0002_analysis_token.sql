-- 每次开始分析时换一张请求票。晚到的旧结果对不上这张票，就不能覆盖新摘要。
ALTER TABLE jobs ADD COLUMN analysis_token TEXT;
