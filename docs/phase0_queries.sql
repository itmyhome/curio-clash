-- Phase 0.5 数据分析查询（D1 / SQLite）
-- 跑法：npx wrangler d1 execute phase0_db --remote --command "<粘贴一条查询>"
-- 只有 v0.4.1 起的对局带 rules_ver='v2' 和 phase0_bouts；v0.4 上线到 v0.4.1 之间的对局也是 v2 规则，但这些字段为空。

-- ================================================================ 一、Phase 0.5 三个验证指标
-- ① 6 局完赛率（目标 ≥65%）：至少结算过 1 局的测试者里，打到第 6 局的比例
SELECT COUNT(*) AS testers,
       SUM(max_duel >= 6) AS finished_6,
       ROUND(100.0 * SUM(max_duel >= 6) / COUNT(*), 1) AS finish_rate_pct
FROM (SELECT session_id, MAX(duel_idx) AS max_duel FROM phase0_logs WHERE rules_ver = 'v2' GROUP BY session_id);

-- 各局的流失：每一局还剩多少测试者
SELECT duel_idx, COUNT(DISTINCT session_id) AS testers
FROM phase0_logs WHERE rules_ver = 'v2' AND duel_idx <= 7 GROUP BY duel_idx ORDER BY duel_idx;

-- ② 趣味均分（目标 ≥3.8）、③ 分享点击率（目标 ≥8%），按发牌分组和语言拆开
SELECT group_type, lang, COUNT(*) AS duels,
       ROUND(AVG(NULLIF(funny_score, 0)), 2) AS funny_avg,
       ROUND(100.0 * SUM(funny_score > 0) / COUNT(*), 1) AS rated_pct,
       ROUND(100.0 * AVG(share_clicked), 1) AS share_pct
FROM phase0_logs WHERE rules_ver = 'v2' GROUP BY group_type, lang;

-- 第 6 局小结页（v0.5 起，需迁移 0004）：打完 6 局的人里，看到小结 / 分享小结的比例
SELECT COUNT(*) AS finished_6, SUM(summary_viewed) AS viewed, SUM(summary_shared) AS shared,
       ROUND(100.0 * SUM(summary_shared) / NULLIF(SUM(summary_viewed), 0), 1) AS recap_share_pct
FROM phase0_logs WHERE rules_ver = 'v2' AND duel_idx = 6;

-- 有词条（第 3 局起）vs 新手局的趣味分
SELECT CASE WHEN mods = '' THEN 'warm-up' ELSE 'with mods' END AS kind, COUNT(*) AS duels,
       ROUND(AVG(NULLIF(funny_score, 0)), 2) AS funny_avg, ROUND(100.0 * AVG(share_clicked), 1) AS share_pct
FROM phase0_logs WHERE rules_ver = 'v2' GROUP BY kind;

-- ================================================================ 二、平衡性：和模拟器的预期对照
-- 玩家整局胜率（模拟：随手出牌约 43%）、同归于尽率（目标 18–22%）
SELECT ROUND(100.0 * AVG(match_win), 1) AS player_match_win_pct FROM phase0_logs WHERE rules_ver = 'v2';
SELECT ROUND(100.0 * AVG(end_type IN ('mutual_ko', 'coin_flip')), 1) AS mutual_ko_pct, COUNT(*) AS bouts FROM phase0_bouts;

-- 各档 Bot 的玩家整局胜率（v0.6 起，需迁移 0005；模拟：实习保安 50–57%、值班策展人 40–51%、首席档案员 36–39%）
SELECT bot_level, COUNT(*) AS duels, ROUND(100.0 * AVG(match_win), 1) AS player_match_win_pct,
       ROUND(AVG(NULLIF(funny_score, 0)), 2) AS funny_avg
FROM phase0_logs WHERE rules_ver = 'v2' AND bot_level != '' GROUP BY bot_level;

-- 同归于尽时的公平感
SELECT fairness, COUNT(*) AS n FROM phase0_logs WHERE rules_ver = 'v2' AND has_mutual_ko = 1 AND fairness != '' GROUP BY fairness;

-- 三条克制边（目标 62–64%；只看无词条或词条双方都没命中的 Bout，样本少时波动大）
SELECT CASE WHEN player_size_cls = 2 AND bot_size_cls = 1 THEN '巨物胜中型'
            WHEN player_size_cls = 1 AND bot_size_cls = 0 THEN '中型胜掌心'
            WHEN player_size_cls = 0 AND bot_size_cls = 2 THEN '掌心胜巨物(全部)' END AS edge,
       COUNT(*) AS bouts, ROUND(100.0 * AVG(player_win), 1) AS win_pct
FROM phase0_bouts
WHERE mod_hit_player = 0 AND mod_hit_bot = 0
  AND ((player_size_cls = 2 AND bot_size_cls = 1) OR (player_size_cls = 1 AND bot_size_cls = 0) OR (player_size_cls = 0 AND bot_size_cls = 2))
GROUP BY edge;

-- ================================================================ 三、展台词条与布阵
-- 每个词条：出现次数、玩家命中率、手里有牌却没放上去的比例、命中 / 未命中时的胜率
SELECT mod_id, COUNT(*) AS bouts,
       ROUND(100.0 * AVG(mod_hit_player), 1) AS player_hit_pct,
       ROUND(100.0 * AVG(CASE WHEN player_avail_hits > 0 THEN mod_hit_player END), 1) AS hit_when_possible_pct,
       ROUND(100.0 * AVG(CASE WHEN mod_hit_player = 1 AND mod_hit_bot = 0 THEN player_win END), 1) AS win_only_player_hit,
       ROUND(100.0 * AVG(CASE WHEN mod_hit_player = 0 AND mod_hit_bot = 1 THEN player_win END), 1) AS win_only_bot_hit
FROM phase0_bouts WHERE mod_id != '' GROUP BY mod_id ORDER BY bouts DESC;

-- 每局命中增益词条数（模拟：按词条布阵约 1.3 个 / 局，随手约 0.6 个）与整局胜率
SELECT mod_hits_player, COUNT(*) AS duels, ROUND(100.0 * AVG(match_win), 1) AS match_win_pct
FROM phase0_logs WHERE rules_ver = 'v2' AND mods != '' GROUP BY mod_hits_player ORDER BY mod_hits_player;

-- 玩家会不会按词条布阵：自身型词条里，手上有符合的牌时，真的派上去的比例（随手派约为 3/4 × 命中牌占比）
SELECT ROUND(100.0 * AVG(mod_hit_player), 1) AS placed_pct, COUNT(*) AS bouts
FROM phase0_bouts WHERE player_avail_hits > 0;

-- 越往后的局，玩家越会用词条吗
SELECT l.duel_idx, ROUND(100.0 * AVG(b.mod_hit_player), 1) AS placed_pct, COUNT(*) AS bouts
FROM phase0_bouts b JOIN phase0_logs l ON l.id = b.log_id
WHERE b.player_avail_hits > 0 GROUP BY l.duel_idx ORDER BY l.duel_idx;
