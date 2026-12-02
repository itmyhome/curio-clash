// 日志测试：用 Node 自带 SQLite 模拟 D1，分别测“没跑 0003 迁移”和“跑了 0003 迁移”两种库。
// 用法：node --experimental-sqlite --import ./tests/register-json.mjs tests/logs.mjs
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost as deal } from "../functions/api/deal.js";
import { onRequestPost as resolve } from "../functions/api/resolve.js";
import { onRequestPost as feedback } from "../functions/api/feedback.js";

const OLD_SCHEMA = `
CREATE TABLE phase0_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, duel_idx INTEGER NOT NULL,
  group_type TEXT NOT NULL, copy_variant TEXT NOT NULL, match_type TEXT NOT NULL, has_mutual_ko INTEGER NOT NULL DEFAULT 0,
  funny_score INTEGER DEFAULT 0, fairness TEXT DEFAULT '', share_clicked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE phase0_resolved (nonce TEXT PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`;

function d1(db) { // D1 接口的最小子集：prepare().bind().run()、batch()
  const stmt = (sql) => ({
    bind: (...args) => ({
      run: async () => {
        const r = db.prepare(sql).run(...args.map((v) => (v === undefined ? null : v)));
        return { meta: { last_row_id: Number(r.lastInsertRowid) } };
      },
      all: async () => ({ results: db.prepare(sql).all(...args) }),
    }),
  });
  return {
    prepare: stmt,
    batch: async (list) => {
      db.exec("BEGIN");
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}

async function play(env, n) {
  let last = null;
  const post = (fn, body) => fn({ request: new Request("http://x", { method: "POST", body: JSON.stringify(body) }), env });
  for (let k = 0; k < n; k++) {
    const d = await (await post(deal, { session_id: `s${k % 4}`, duel_idx: (k % 6) + 1 })).json();
    const remain = d.player_hand.filter((c) => c.iid !== d.bot_banned_iid).map((c) => c.iid);
    const r = await post(resolve, { token: d.token, ban_opp_iid: d.bot_hand[k % 5].iid, order: remain.slice(0, 3), lang: k % 2 ? "zh" : "en" });
    if (r.status !== 200) throw new Error(`resolve ${r.status}`);
    last = await r.json();
  }
  return last;
}
const fb = (env, body) => feedback({ request: new Request("http://x", { method: "POST", body: JSON.stringify(body) }), env });
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } };
const quiet = console.error;

// ① 没跑 0003：游戏照常，日志退回旧字段
{
  const db = new DatabaseSync(":memory:");
  db.exec(OLD_SCHEMA);
  console.error = () => {};
  await play({ MATCH_SECRET: "x".repeat(32), DB: d1(db) }, 12);
  console.error = quiet;
  const n = db.prepare("SELECT COUNT(*) AS n FROM phase0_logs").get().n;
  assert(n === 12, `old schema logs ${n}`);
  console.log(`① 未迁移：12 局全部结算，phase0_logs 写入 ${n} 行（旧字段）`);
}

// ② 跑了 0003：新字段和每个 Bout 都写进去
{
  const db = new DatabaseSync(":memory:");
  db.exec(OLD_SCHEMA);
  db.exec(fs.readFileSync("migrations/0003_phase0_v2_logs.sql", "utf8"));
  db.exec(fs.readFileSync("migrations/0005_phase0_bot_level.sql", "utf8"));
  await play({ MATCH_SECRET: "x".repeat(32), DB: d1(db) }, 60);
  const logs = db.prepare("SELECT * FROM phase0_logs").all();
  const bouts = db.prepare("SELECT * FROM phase0_bouts").all();
  assert(logs.length === 60 && bouts.length === 180, `rows ${logs.length}/${bouts.length}`);
  assert(logs.every((l) => l.rules_ver === "v2" && l.player_hand.split(",").length === 5 && l.bot_hand.split(",").length === 5), "hands");
  assert(logs.every((l) => (l.duel_idx >= 3) === (l.mods.split(",").filter(Boolean).length === 3)), "mods from duel 3");
  assert(logs.every((l) => l.player_wins + l.bot_wins === 3 && l.match_win === (l.player_wins >= 2 ? 1 : 0)), "wins");
  assert(new Set(logs.map((l) => l.lang)).size === 2, "lang");
  // Bot 档位：前 2 局实习保安；之后按同一测试者上 2 局的胜负（连输 → 实习保安，连赢 → 首席档案员，其余 → 值班策展人）
  const bySession = {};
  for (const l of logs) (bySession[l.session_id] ||= []).push(l);
  for (const rows of Object.values(bySession)) {
    rows.sort((a, b) => a.id - b.id);
    rows.forEach((l, i) => {
      const prev = rows.slice(Math.max(0, i - 2), i).map((x) => x.match_win);
      const want = l.duel_idx < 3 ? "intern"
        : prev.length === 2 && prev.every((w) => w === 0) ? "intern"
        : prev.length === 2 && prev.every((w) => w === 1) ? "archivist" : "curator";
      assert(l.bot_level === want, `bot level ${l.bot_level} want ${want} (duel ${l.duel_idx}, prev ${prev})`);
    });
  }
  const lv = {};
  logs.forEach((l) => { lv[l.bot_level] = (lv[l.bot_level] || 0) + 1; });
  console.log("   Bot 档位分布：", JSON.stringify(lv));
  for (const l of logs) {
    const bs = bouts.filter((b) => b.log_id === l.id);
    assert(bs.length === 3 && bs.reduce((s, b) => s + b.player_win, 0) === l.player_wins, "bouts per log");
    assert(bs.every((b) => b.bot_iid !== l.player_ban_iid), "banned bot card never in bouts");
    assert(bs.every((b) => (b.mod_id === "") === (l.duel_idx < 3)), "bout mod");
  }
  const s = db.prepare(`SELECT mod_id, COUNT(*) n, SUM(mod_hit_player) hit, AVG(player_avail_hits) avail FROM phase0_bouts
    WHERE mod_id != '' GROUP BY mod_id ORDER BY n DESC LIMIT 3`).all();
  console.log(`② 已迁移：phase0_logs ${logs.length} 行、phase0_bouts ${bouts.length} 行，字段校验通过`);
  console.log("   示例行：", JSON.stringify(bouts.find((b) => b.mod_id)));
  console.log("   示例聚合：", JSON.stringify(s));
  // docs/phase0_queries.sql 里的每条查询都要能跑（需要全部迁移）
  db.exec(fs.readFileSync("migrations/0004_phase0_summary.sql", "utf8"));
  const sql = fs.readFileSync("docs/phase0_queries.sql", "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const queries = sql.split(";").map((q) => q.trim()).filter(Boolean);
  for (const q of queries) db.prepare(q).all();
  console.log(`   docs/phase0_queries.sql：${queries.length} 条查询全部能跑`);
}

// ③ 小结页的查看 / 分享：没跑 0004 时跳过不报错，跑了之后写到对应那一局
{
  const db = new DatabaseSync(":memory:");
  db.exec(OLD_SCHEMA);
  db.exec(fs.readFileSync("migrations/0003_phase0_v2_logs.sql", "utf8"));
  db.exec(fs.readFileSync("migrations/0005_phase0_bot_level.sql", "utf8"));
  const env = { MATCH_SECRET: "x".repeat(32), DB: d1(db) };
  const last = await play(env, 6);
  console.error = () => {};
  const r0 = await (await fb(env, { log_token: last.log_token, action: "summary_view" })).json();
  console.error = quiet;
  assert(r0.ok, "summary_view without 0004");
  db.exec(fs.readFileSync("migrations/0004_phase0_summary.sql", "utf8"));
  await fb(env, { log_token: last.log_token, action: "summary_view" });
  await fb(env, { log_token: last.log_token, action: "summary_share" });
  const row = db.prepare("SELECT duel_idx, summary_viewed, summary_shared FROM phase0_logs ORDER BY id DESC LIMIT 1").get();
  assert(row.summary_viewed === 1 && row.summary_shared === 1 && row.duel_idx === 6, `summary row ${JSON.stringify(row)}`);
  const others = db.prepare("SELECT SUM(summary_viewed) s FROM phase0_logs WHERE duel_idx != 6").get().s;
  assert(!others, "only the duel-6 row is marked");
  console.log("③ 小结页：未跑 0004 时跳过不报错；跑了之后第 6 局那一行记下查看和分享");

  // ④ 0006 战报双版式 & 毒舌红章预览埋点：没跑 0006 时跳过不报错，跑了之后正确写入
  console.error = () => {};
  const rStamp0 = await (await fb(env, { log_token: last.log_token, action: "stamp_preview" })).json();
  console.error = quiet;
  assert(rStamp0.ok, "stamp_preview without 0006");
  db.exec(fs.readFileSync("migrations/0006_phase0_share_funnel.sql", "utf8"));
  await fb(env, { log_token: last.log_token, action: "stamp_preview" });
  await fb(env, { log_token: last.log_token, action: "receipt_view" });
  const row6 = db.prepare("SELECT stamp_previewed, receipt_viewed FROM phase0_logs ORDER BY id DESC LIMIT 1").get();
  assert(row6.stamp_previewed === 1 && row6.receipt_viewed === 1, `funnel row ${JSON.stringify(row6)}`);
  console.log("④ 战报卡点漏斗：未跑 0006 时跳过不报错；跑了之后正确记下红章预览与小票切换");
}
