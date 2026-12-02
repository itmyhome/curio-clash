-- 0005：记录这一局 Bot 的档位（intern 实习保安 / curator 值班策展人 / archivist 首席档案员）。
-- ALTER TABLE 不能重复执行：只跑一次，重复跑会报 duplicate column，可以忽略。
-- 没跑这个迁移时 resolve.js 会少写这一列，其余照常。
ALTER TABLE phase0_logs ADD COLUMN bot_level TEXT DEFAULT '';
