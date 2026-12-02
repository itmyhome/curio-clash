// 接口冒烟测试：不用 wrangler，直接调用 Pages Functions 的 onRequestPost，D1 用内存假对象。
// 用法：node --import ./tests/register-json.mjs tests/smoke.mjs
import { onRequestPost as deal } from "../functions/api/deal.js";
import { onRequestPost as resolve } from "../functions/api/resolve.js";
import { onRequestPost as feedback } from "../functions/api/feedback.js";

const nonces = new Set();
let lastId = 0;
const DB = {
  async batch(list) { return Promise.all(list.map((st) => st.run())); },
  prepare(sql) {
    return {
      bind(...args) {
        return {
          async run() {
            if (sql.includes("phase0_resolved")) {
              if (nonces.has(args[0])) throw new Error("UNIQUE constraint failed");
              nonces.add(args[0]);
            }
            return { meta: { last_row_id: ++lastId } };
          },
          async all() { return { results: [] }; },
        };
      },
    };
  },
};
const env = { MATCH_SECRET: "local-smoke-test-secret-0123456789", DB };
const post = (fn, body) => fn({ request: new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }), env });
const assert = (cond, msg) => { if (!cond) { console.error("FAIL:", msg); process.exit(1); } };

let matchWins = 0;
const N = 300;
for (let k = 0; k < N; k++) {
  const duelIdx = (k % 6) + 1;
  const d = await (await post(deal, { session_id: `s${k % 50}`, duel_idx: duelIdx })).json();
  assert(d.player_hand.length === 5 && d.bot_hand.length === 5, "hand size 5");
  assert(d.modifiers.length === (duelIdx >= 3 ? 3 : 0), "modifiers from duel 3");
  assert(new Set(d.modifiers.map((m) => m.id)).size === d.modifiers.length, "distinct modifiers");
  assert(d.player_hand.every((c) => c.mod_hl.length === d.modifiers.length), "highlights per bout");
  assert(!("hp" in d.player_hand[0]) && !("tier" in d.bot_hand[0]), "no hidden stats leaked in deal");
  const remain = d.player_hand.filter((c) => c.iid !== d.bot_banned_iid).map((c) => c.iid);
  assert(remain.length === 4, "4 left after bot ban");
  const ban = d.bot_hand[Math.floor(Math.random() * 5)].iid;
  const order = remain.sort(() => Math.random() - 0.5).slice(0, 3);
  const r1 = await post(resolve, { token: d.token, ban_opp_iid: ban, order });
  const r = await r1.json();
  assert(r1.status === 200 && r.rounds.length === 3, `resolve ok: ${JSON.stringify(r).slice(0, 200)}`);
  assert(r.rounds.every((rd) => rd.bot.iid !== ban), "banned bot card never plays");
  assert(r.rounds.every((rd, i) => rd.player.iid === order[i]), "player order respected");
  assert(r.rounds.every((rd, i) => (rd.modifier?.id ?? null) === (d.modifiers[i]?.id ?? null)), "modifier per bout");
  matchWins += r.match_win ? 1 : 0;
  if (k === 0) {
    const again = await post(resolve, { token: d.token, ban_opp_iid: ban, order });
    assert(again.status === 409, "replay rejected");
    const bad = await post(resolve, { token: (await (await post(deal, { session_id: "x", duel_idx: 3 })).json()).token, ban_opp_iid: ban, order });
    assert(bad.status === 400, "order from another hand rejected");
    const fb = await (await post(feedback, { log_token: r.log_token, funny_score: 4, fairness: "fair" })).json();
    assert(fb.ok, "feedback ok");
  }
  if (k === 2) console.log("sample deal modifiers:", JSON.stringify(d.modifiers), "\nsample round:", JSON.stringify({ ...r.rounds[0], sim: { ...r.rounds[0].sim, log: r.rounds[0].sim.log.slice(0, 2) } }).slice(0, 900));
}
console.log(`OK: ${N} duels dealt and resolved; random player won ${(100 * matchWins / N).toFixed(0)}% of matches vs bot`);
