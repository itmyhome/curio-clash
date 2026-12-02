// 3 档 Bot 强度测试：两种玩家（随手 / 照词条贪心）对每档 Bot 的整局胜率，以及首席档案员排兵的耗时。
// 用法：node --import ./tests/register-json.mjs tests/bots.mjs [局数]
import { drawHand, drawMods } from "../functions/api/_shared.js";
import { arrangeByMods, banByMods, fightV2, MOD_MAP } from "../functions/api/_battle.js";
import { planBot } from "../functions/api/_bots.js";

const N = +(process.argv[2] || 3000);
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
const players = {
  random: (hand, botHand, mods) => ({ ban: Math.floor(Math.random() * 5), lineup: (rem) => shuffle(rem).slice(0, 3) }),
  greedy: (hand, botHand, mods) => ({ ban: mods.length ? banByMods(botHand, mods) : Math.floor(Math.random() * 5), lineup: (rem) => arrangeByMods(rem, mods) }),
};
for (const level of ["intern", "curator", "archivist"]) {
  const row = [];
  let ms = 0;
  for (const [pname, strat] of Object.entries(players)) {
    let wins = 0;
    for (let k = 0; k < N; k++) {
      const used = new Set();
      const ph = drawHand(false, used);
      const bh = drawHand(false, used);
      const mods = drawMods();
      const t0 = performance.now();
      const plan = planBot(level, ph, bh, mods);
      ms += performance.now() - t0;
      const s = strat(ph, bh, mods);
      const rem = ph.filter((_, i) => i !== plan.banIdx);
      const mine = s.lineup(rem);
      const theirs = plan.plans[s.ban];
      let w = 0;
      for (let b = 0; b < 3; b++) if (fightV2(mine[b], theirs[b], MOD_MAP.get(mods[b])).aWins) w++;
      if (w >= 2) wins++;
    }
    row.push(`${pname} 玩家胜率 ${(100 * wins / N).toFixed(1)}%`);
  }
  console.log(`${level.padEnd(9)} | ${row.join(" | ")} | 排兵平均耗时 ${(ms / (2 * N)).toFixed(2)} ms`);
}
