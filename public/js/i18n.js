// 完整中英双语字典（涵盖 V1.0 三层闭环、20 本策展册、六大卡点、三大社交核武器与 V1.1 商店预埋）
export const I18N = {
  en: {
    title: "Curio Clash",
    subtitle: "24,000 Real Artifacts · Zero Pay-to-Win",
    langBtn: "中文",
    rulesBtn: "Rules",
    tabs: {
      crates: "Crates",
      arcade: "Arcade",
      balatro: "World Tour",
      duel: "Duel",
      blitz: "Appraisal",
      showcase: "Deck",
      missions: "Tasks",
      leaderboard: "Rankings",
      codex: "Exhibits",
      social: "Provenance",
      shop: "Shop",
    },
    freeCrates: (n) => `${n} Crates`,
    dust: (n) => `${n} Dust`,
    owned: (n, tot) => `${n}/${tot}`,
    passBadge: "Night Pass",
    footer: "Unofficial game using Open Access public domain data from The Met. Not affiliated with or endorsed by The Metropolitan Museum of Art.",
    rulesTitle: "30-Second Rules",
    rules: [
      "<strong>Size Triangle:</strong> 🗿 Giants (60 cm+) beat 📦 mid-size, mid-size beats ✋ palm-size (<15 cm), and palm-size beats 10× giants via Ankle-Breaker!",
      "<strong>2-Act Live Pivot:</strong> Act 1: Ban 1 opponent card and clash Bout 1 Vanguard. Act 2: After seeing Bout 1's reveal, adapt your remaining cards for Bouts 2 & 3!",
      "<strong>3-Card Synergies:</strong> Combine your Bout 1 + 2 + 3 trio to trigger Scale Trifecta (+10% HP), Wing Synergy (+10% Crit/+6% HP), Era Echo (+2 ATK), Pocket Squad (75% First-Strike), or Colossus Wall (−6% dmg taken).",
      "<strong>1 Curator Tactic / Duel:</strong> Secretly deploy 🛡️ Reinforce Glass (+18% HP), 📸 Flash Photo (R1 First-Strike+Crit), 🪞 Pedestal Bluff (nullify modifier), or 🔥 Double Stakes (2-point comeback!).",
    ],
    gotIt: "Got it — Let's Brawl!",
    palm: "Palm", mid: "Mid", giant: "Giant",
    bout: (n) => `Bout ${n}`,
    you: "You", bot: "Bot", and: " & ",
    appliedTo: (w) => `applied to ${w}`, noOne: "no one matched",
    ankle: (mine) => `🦶 Ankle-Breaker: ${mine ? "your" : "Opponent's"} palm piece slipped through the giant's cracks`,
    firstKO: "⚡ First-strike KO — no hit back",
    coinFlip: (w) => `🪙 Exact Tie — Coin Flip: ${w} WON!`,
    mutual: (w, a, b) => `💥 Mutual KO! ${w} fell shallower (${a} vs ${b} HP)`,
    youWin: (n) => `✅ YOU WIN in ${n} rounds`, botWins: (n) => `❌ OPPONENT WINS in ${n} rounds`,
    matchWon: "🏆 Match Won", matchLost: "💀 Match Lost",
    clash: "⚔️ CLASH! (Reveal & Fight)", resetOrder: "Reset Order",
    instant: (on) => `⚡ Instant: ${on ? "ON" : "OFF"}`, skip: "Skip ▶▶", logToggle: "Round-by-round log",
    popCrit: "CRIT", popMiss: "MISS",
    stampWin: "WINNER", stampWinMutual: "LESS SHATTERED", stampLose: "DEFEATED", stampLoseMutual: "SHATTERED",
    stampGiftShopSolo: "SOLOED BY GIFT SHOP JUNK",
    scaleBarTitle: "TRUE PHYSICAL SCALE · VS 175 cm NIGHT GUARD",
    guardLabel: "175 cm Guard",
    shareDisclaimer: "Unofficial game using Met Open Access data. Not affiliated with or endorsed by The Metropolitan Museum of Art.",
    sharePlay: (host) => `Play Curio Clash → ${host}`,
    stamps: { default: "Default", skill: "SKILL ISSUE", giftshop: "GIFT SHOP JUNK", emotional: "EMOTIONAL DAMAGE" },
    receiptSkins: {
      default: "Night-Shift Incident",
      auction_return: "Auction Return Slip",
      evidence_tag: "Evidence Locker Tag",
      flat_pack: "Flat-Pack Manual",
    },
    depts: {},
  },
  zh: {
    title: "奇珍对撞",
    subtitle: "24,081 件真实大都会馆藏 · 0% 氪金策略卡牌",
    langBtn: "EN",
    rulesBtn: "规则",
    tabs: {
      crates: "补给箱",
      arcade: "游乐场",
      balatro: "世界巡展",
      duel: "盲斗",
      blitz: "午夜鉴宝",
      showcase: "展柜",
      missions: "任务",
      leaderboard: "排行",
      codex: "策展册",
      social: "换卡",
      shop: "商店",
    },
    freeCrates: (n) => `${n} 箱`,
    dust: (n) => `${n} 金粉`,
    owned: (n, tot) => `${n}/${tot}`,
    passBadge: "夜班通行证",
    footer: "非官方独立游戏，使用大都会艺术博物馆（The Met）开放获取的公有领域数据，与该馆无关联，也未获其认可。",
    rulesTitle: "30 秒看懂完整玩法",
    rules: [
      "<strong>体型克制环：</strong>🗿 巨物（≥60cm）克 📦 中型，中型克 ✋ 掌心件（<15cm），掌心件遇 10 倍巨物触发「钻缝修脚」反杀！",
      "<strong>两段式临场变阵：</strong>第 1 幕 Ban 掉对面 1 张并派先锋打第 1 场；看完亮牌与暗招状态后，第 2 幕临场排第 2、3 场！",
      "<strong>5 大 3 卡出战羁绊：</strong>3 张出战卡可激活三体平衡(+10%HP)、同馆联动(+10%暴击+6%HP)、时代共振(+2攻)、暗杀小队(75%先手)、泰坦重压(减伤6%)！",
      "<strong>每局 1 枚馆长暗招：</strong>可暗扣 🛡️加厚玻璃(+18%HP)、📸闪光偷袭(首击必先必暴)、🪞展台调包(废掉双方词条)、🔥孤注一掷(本场计 2 分逆天翻盘)！",
    ],
    gotIt: "明白了，开始夜班！",
    palm: "掌心", mid: "中型", giant: "巨物",
    bout: (n) => `第 ${n} 场`,
    you: "你", bot: "对手", and: "和",
    appliedTo: (w) => `${w}生效`, noOne: "双方未命中",
    ankle: (mine) => `🦶 钻缝修脚：${mine ? "你的" : "对手的"}掌心件钻缝反杀巨物`,
    firstKO: "⚡ 先手击倒，对方没能还手",
    coinFlip: (w) => `🪙 完全打平，掷硬币：${w}获胜！`,
    mutual: (w, a, b) => `💥 同归于尽！${w}碎得更浅（${a} 对 ${b} HP）`,
    youWin: (n) => `✅ 你赢了（${n} 回合）`, botWins: (n) => `❌ 对手获胜（${n} 回合）`,
    matchWon: "🏆 本局获胜", matchLost: "💀 本局落败",
    clash: "⚔️ 开打！（掀底牌结算）", resetOrder: "重新排阵",
    instant: (on) => `⚡ 秒出结果：${on ? "开" : "关"}`, skip: "跳过 ▶▶", logToggle: "逐回合战报",
    popCrit: "暴击", popMiss: "闪避",
    stampWin: "胜者", stampWinMutual: "碎得更浅", stampLose: "落败", stampLoseMutual: "碎了",
    stampGiftShopSolo: "地摊货单杀名作",
    scaleBarTitle: "真实物理比例尺 · 对比 175 cm 夜班保安",
    guardLabel: "175 cm 保安",
    shareDisclaimer: "非官方独立游戏，使用大都会艺术博物馆开放获取数据，与该馆无关联，也未获其认可。",
    sharePlay: (host) => `来玩奇珍对撞 Curio Clash → ${host}`,
    stamps: { default: "默认", skill: "菜就多练", giftshop: "滚去纪念品店", emotional: "精神破防" },
    receiptSkins: {
      default: "夜班事故赔偿单",
      auction_return: "拍卖行流拍退货单",
      evidence_tag: "证物室扣押单",
      flat_pack: "平板文物拼装失败单",
    },
    depts: {
      "Ancient West Asian Art": "古代西亚艺术部", "Arms and Armor": "武器盔甲部", "Asian Art": "亚洲艺术部",
      "Costume Institute": "服装学院", "Drawings and Prints": "素描版画部", "Egyptian Art": "埃及艺术部",
      "European Paintings": "欧洲绘画部", "European Sculpture and Decorative Arts": "欧洲雕塑与装饰艺术部",
      "Greek and Roman Art": "希腊罗马艺术部", "Islamic Art": "伊斯兰艺术部", "Medieval Art": "中世纪艺术部",
      "Modern and Contemporary Art": "现当代艺术部", "Musical Instruments": "乐器部", "Photographs": "摄影部",
      "Robert Lehman Collection": "罗伯特·雷曼收藏", "The American Wing": "美国馆", "The Cloisters": "修道院分馆",
      "The Libraries": "图书馆",
    },
  },
};

let zhCuratedNameMap = null;
let zhCuratedPromise = null;

/**
 * 异步加载精选核心文物中文短名映射表（约 1,500–2,000 件高频文物），未命中时回退至清洗后的英文短名。
 */
export async function loadCuratedZhNames() {
  if (zhCuratedNameMap) return zhCuratedNameMap;
  if (!zhCuratedPromise) {
    zhCuratedPromise = fetch("/data/zh_curated_names.json")
      .then((r) => (r.ok ? r.json() : {}))
      .then((data) => {
        zhCuratedNameMap = data && typeof data === "object" ? data : {};
        return zhCuratedNameMap;
      })
      .catch(() => {
        zhCuratedNameMap = {};
        return zhCuratedNameMap;
      });
  }
  return zhCuratedPromise;
}

/**
 * 清洗 The Met 冗长英文学术原名：剥离尾部括号注解与次级副标题，确保在紧凑卡面 2 行内完整可读。
 */
export function cleanEnTitle(rawTitle) {
  let s = String(rawTitle || "").trim();
  if (!s) return "Untitled Artifact";
  // 去除尾部括号内冗长学术说明（保留短标识如 "(pair)" 若总长本来就短）
  if (s.length > 26) {
    s = s.replace(/\s*\([^)]{8,}\)\s*$/g, "").replace(/\s*\[[^\]]{6,}\]\s*$/g, "");
  }
  // 若存在冒号/分号后的超长副标题，截取主标题
  const sepIdx = s.search(/[;:—–]/);
  if (sepIdx >= 8 && s.length > 36) {
    s = s.slice(0, sepIdx).trim();
  }
  // 去掉尾部多余标点
  s = s.replace(/[,;:\-–—\s]+$/, "").trim();
  return s || String(rawTitle || "").trim();
}

/**
 * 返回适合当前语言与紧凑卡面展示的文物标题（中文模式下优先命中精选幽默短名，其次清洗英文名）。
 */
export function formatCardTitle(card, lang = "en") {
  const raw = typeof card === "string" ? card : (card?.short_title || card?.title || "");
  const iid = typeof card === "object" && card ? String(card.iid ?? "") : "";
  const cleanEn = cleanEnTitle(raw);
  if (lang === "zh" && iid && zhCuratedNameMap && zhCuratedNameMap[iid]) {
    return zhCuratedNameMap[iid];
  }
  return cleanEn;
}

export function getLang() {
  try {
    const qLang = new URLSearchParams(location.search).get("lang");
    if (qLang === "en" || qLang === "zh") return qLang;
  } catch {}
  return localStorage.getItem("cc_lang") || ((navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en");
}
export function setLang(l) {
  localStorage.setItem("cc_lang", l);
}
export function tOf(lang) {
  return I18N[lang] || I18N.en;
}
export function L(obj, key, lang) {
  if (!obj) return "";
  return lang === "zh" && obj[`${key}_zh`] ? obj[`${key}_zh`] : obj[key] || "";
}
export function deptLabel(dept, lang) {
  const t = tOf(lang);
  return (t.depts && t.depts[dept]) || dept || "";
}
export function yearLabel(y, lang) {
  return lang === "zh" ? String(y ?? "").replace(/^(\d+)\s*BCE$/, "公元前 $1 年") : String(y ?? "");
}
export function fmtCm(cm) {
  if (!cm) return "? cm";
  return `${cm < 10 ? Number(cm).toFixed(1).replace(/\.0$/, "") : Math.round(cm)} cm`;
}
export function sizeBadge(cm, lang) {
  const t = tOf(lang);
  if (!cm) return "?";
  const r = fmtCm(cm);
  if (cm < 15) return `✋ ${r} (${t.palm})`;
  if (cm < 60) return `📦 ${r} (${t.mid})`;
  return `🗿 ${r} (${t.giant})`;
}
export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
