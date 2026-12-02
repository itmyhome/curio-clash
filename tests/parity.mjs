// JS 端一致性测试：读 docs/parity_check.py 生成的对局列表，用线上 fightV2 跑一遍，输出各组统计。
// 用法（由 parity_check.py 调用）：node tests/parity.mjs <cards.json> <pairs.json> <out.json>
import fs from "node:fs";
import { fightV2, MODS, modHits } from "../functions/api/_battle.js";

const [cardsPath, pairsPath, outPath] = process.argv.slice(2);
const cards = JSON.parse(fs.readFileSync(cardsPath, "utf8")).filter((c) => c.playable);
const { A, B, mod } = JSON.parse(fs.readFileSync(pairsPath, "utf8"));
const groups = {};
const hits = [];
const wins = [];
const mutuals = [];
for (let i = 0; i < A.length; i++) {
  const m = mod[i] >= 0 ? MODS[mod[i]] : null;
  const r = fightV2(cards[A[i]], cards[B[i]], m);
  const key = m ? m.id : "none";
  const g = (groups[key] ||= { n: 0, win: 0, mutual: 0, timeout: 0 });
  g.n++;
  g.win += r.aWins ? 1 : 0;
  g.mutual += r.isMutualKO ? 1 : 0;
  g.timeout += r.endType === "timeout" ? 1 : 0;
  const [ha, hb] = modHits(m, cards[A[i]], cards[B[i]]);
  hits.push((ha ? 1 : 0) + (hb ? 2 : 0));
  wins.push(r.aWins ? 1 : 0);
  mutuals.push(r.isMutualKO ? 1 : 0);
}
fs.writeFileSync(outPath, JSON.stringify({ groups, hits, wins, mutuals }));
