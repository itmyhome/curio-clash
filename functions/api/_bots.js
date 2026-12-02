// 3 档人味 Bot（总案：实习保安 → 值班策展人 → 首席档案员）。
// 所有决定都在发牌时做完、锁进 token：Bot 先 ban 玩家 1 张，再为“玩家 ban 掉 Bot 第 i 张”的 5 种情况各排一套出战阵容。
// Bot 从不看玩家的出战顺序。
import { MOD_MAP, arrangeByMods, banByMods, fightV2, placeScore } from "./_battle.js";

export const BOT_LEVELS = {
  intern: { en: "Intern Guard", zh: "实习保安", blurbEn: "New on the job. Bans and lines up at random.", blurbZh: "刚上岗，ban 卡和排兵全靠手气。" },
  curator: { en: "Duty Curator", zh: "值班策展人", blurbEn: "Greedy for exhibit modifiers — and predictable because of it.", blurbZh: "见到展台词条就想吃，也因此容易被预判。" },
  archivist: { en: "Chief Archivist", zh: "首席档案员", blurbEn: "Knows every object in the archive and counter-picks your likely lineup.", blurbZh: "熟悉库房里每一件藏品，会预判你的排兵并针对布阵。" },
};

const without = (arr, i) => arr.filter((_, j) => j !== i);

function shuffled(arr, rand) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function perms3(n) {
  const out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    if (i !== j && j !== k && i !== k) out.push([i, j, k]);
  }
  return out;
}

// ---------------------------------------------------------------- 实习保安：全随机
function planIntern(playerHand, botHand, mods, rand) {
  const banIdx = Math.floor(rand() * playerHand.length);
  const plans = botHand.map((_, i) => shuffled(without(botHand, i), rand).slice(0, 3));
  return { banIdx, plans };
}

// ---------------------------------------------------------------- 值班策展人：按词条 ban、按词条排（v0.4 起的默认 Bot）
function planCurator(playerHand, botHand, mods, rand) {
  const banIdx = mods.length ? banByMods(playerHand, mods, rand) : Math.floor(rand() * playerHand.length);
  const plans = botHand.map((_, i) => arrangeByMods(without(botHand, i), mods, rand));
  return { banIdx, plans };
}

// ---------------------------------------------------------------- 首席档案员：估算每对卡在每个 Bout 的胜率，ban 和布阵都按期望胜场数最优
// 它会读玩家手牌的面板（库房档案员的“设定”），但仍不看玩家的出战顺序：
// 玩家的排法按 50% “照词条贪心排” + 50% 随手排 来预判（田忌赛马式针对布阵）。
export const ARCHIVIST_SIMS = 16;

function winMatrix(botHand, playerHand, mods, rand, sims) {
  // W[b][p][bout] = Bot 第 b 张对玩家第 p 张、在该 Bout 词条下的胜率
  return botHand.map((bc) => playerHand.map((pc) => [0, 1, 2].map((bout) => {
    const m = mods[bout] ? MOD_MAP.get(mods[bout]) : null;
    let w = 0;
    for (let k = 0; k < sims; k++) if (fightV2(bc, pc, m, rand).aWins) w++;
    return w / sims;
  })));
}

// 玩家剩下的牌（下标）在每个 Bout 出现的概率：50% 贪心 + 50% 随机
function playerBoutDist(playerHand, remainIdx, mods, rand) {
  const cards = remainIdx.map((i) => playerHand[i]);
  const greedy = mods.length ? arrangeByMods(cards, mods, rand) : null;
  return [0, 1, 2].map((bout) => remainIdx.map((pi) => {
    const uni = 1 / remainIdx.length;
    if (!greedy) return uni;
    return 0.5 * uni + 0.5 * (greedy[bout] === playerHand[pi] ? 1 : 0);
  }));
}

// Bot 从 botIdx 里选 3 张排到 3 个 Bout，使期望胜场数最大；返回 [排法(下标), 期望胜场]
function bestLineup(W, botIdx, remainIdx, dist) {
  let best = null;
  let bestV = -1;
  for (const p of perms3(botIdx.length)) {
    let v = 0;
    for (let bout = 0; bout < 3; bout++) {
      const b = botIdx[p[bout]];
      remainIdx.forEach((pi, k) => { v += dist[bout][k] * W[b][pi][bout]; });
    }
    if (v > bestV) { bestV = v; best = p.map((x) => botIdx[x]); }
  }
  return [best, bestV];
}

function planArchivist(playerHand, botHand, mods, rand, sims = ARCHIVIST_SIMS) {
  const W = winMatrix(botHand, playerHand, mods, rand, sims);
  const all = botHand.map((_, i) => i);
  // ban：试 5 种 ban 法，每种下假设玩家等概率 ban 掉 Bot 任意一张，取期望胜场最高的
  let banIdx = 0;
  let bestBanV = -1;
  const dists = [];
  playerHand.forEach((_, x) => {
    const remain = without(all, x);
    const dist = playerBoutDist(playerHand, remain, mods, rand);
    dists[x] = { remain, dist };
    const v = all.reduce((acc, i) => acc + bestLineup(W, without(all, i), remain, dist)[1], 0) / all.length;
    if (v > bestBanV) { bestBanV = v; banIdx = x; }
  });
  const { remain, dist } = dists[banIdx];
  const plans = all.map((i) => bestLineup(W, without(all, i), remain, dist)[0].map((b) => botHand[b]));
  return { banIdx, plans };
}

export function planBot(level, playerHand, botHand, mods, rand = Math.random) {
  if (level === "intern") return planIntern(playerHand, botHand, mods, rand);
  if (level === "archivist") return planArchivist(playerHand, botHand, mods, rand);
  return planCurator(playerHand, botHand, mods, rand);
}

// 选哪一档：前 2 局新手局 → 实习保安；连输 2 局 → 实习保安兜底；连赢 2 局 → 首席档案员；其余 → 值班策展人
export function chooseLevel(duelIdx, lastTwoWins) {
  if (duelIdx < 3) return "intern";
  if (lastTwoWins.length === 2 && lastTwoWins.every((w) => w === 0)) return "intern";
  if (lastTwoWins.length === 2 && lastTwoWins.every((w) => w === 1)) return "archivist";
  return "curator";
}

