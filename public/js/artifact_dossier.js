// 🏛️ 文物双语百科档案室 + V1.5 镇馆精修与鉴评工坊（1★~3★升星词条 · Oopbuy 打包配件 · PSA 1.0~10.0 评级闪卡 · 乾隆流转朱印）
import {
  GEAR_LABELS,
  PERK_LABELS,
  apiPost,
  cardCombatHintHtml,
  cardEnhancementPillsHtml,
  cardSealsOverlayHtml,
  slabClass,
  slabHeaderHtml,
} from "./api.js";
import { playJackpot } from "./duel_sfx.js";
import { deptLabel, esc, fmtCm, yearLabel } from "./i18n.js";
import { openSlabFlexModal } from "./share_studio.js";

const MET_API_CACHE = new Map();

/**
 * 高频文物英文词根 → 通俗中英品类百科映射（覆盖大都会 2.4 万件馆藏的核心器型）
 */
const ARTIFACT_LEXICON = [
  { re: /\bscarab\w*\b/i, icon: "🪲", zh: "古埃及圣甲虫护身符", en: "Egyptian Scarab Amulet", noteZh: "古埃及人将圣甲虫视为太阳重生与护佑的象征，常雕刻在仅 1~3 厘米的石/釉陶印章背面随身佩戴。", noteEn: "Ancient Egyptian symbol of solar rebirth, carved onto tiny 1–3 cm protective seals and amulets." },
  { re: /\bamulet\b/i, icon: "🧿", zh: "古代护身符", en: "Protective Amulet", noteZh: "古人随身佩戴或随葬的微型庇佑饰物，体积往往小到能放进指尖，但在盲斗中专克巨型石像。", noteEn: "Pocket-sized talisman worn for protection in life or the afterlife — tiny size gives high crit in duels." },
  { re: /\b(armor|armour|gusoku|cuirass|helmet|helm|gauntlet|shield)\b/i, icon: "🛡️", zh: "古代盔甲与防具", en: "Ceremonial / Battle Armor", noteZh: "由铁板、皮革、漆艺或鎏金工艺锻造的古代护身战甲，兼具实战防护与贵族仪典威仪。", noteEn: "Forged iron, lacquer, or gilded armor crafted for battlefield protection and noble pageantry." },
  { re: /\b(sword|katana|wakizashi|dagger|rapier|saber|sabre|scimitar|halberd|spear|lance|axe|blade|tsuba|knife|dirk)\b/i, icon: "⚔️", zh: "古代冷兵器 / 刀剑配件", en: "Historic Blade / Weaponry", noteZh: "古代武士或骑士佩戴的实战兵器与精美刀装，常带有家族徽记或金银错纹饰。", noteEn: "Historic edged weapon or ornate hilt fitting carried by warriors, samurai, or European nobility." },
  { re: /\b(pistol|gun|rifle|musket|cannon|crossbow)\b/i, icon: "🔫", zh: "古董火器 / 猎具", en: "Antique Firearm / Bow", noteZh: "早期燧发/火绳式宫廷猎枪与工艺火器，枪托常镶嵌象牙、贝母或雕花银饰。", noteEn: "Ornate early court firearm or crossbow decorated with inlaid wood, ivory, or engraved metal." },
  { re: /\b(statue|statuette|figurine|bust|sphinx|kouros|buddha|bodhisattva|sculpture|relief|stele)\b/i, icon: "🗿", zh: "古代雕塑 / 石刻浮雕", en: "Sculpture / Stone Relief", noteZh: "以大理石、青铜、木雕或陶土塑就的神像、帝王像或墓碑浮雕，是博物馆展厅的镇馆主角。", noteEn: "Carved stone, bronze, or terracotta figure, deity, or architectural relief from classical sanctuaries." },
  { re: /\b(tapestry|carpet|rug|hanging|banner)\b/i, icon: "🧵", zh: "巨幅织锦挂毯", en: "Monumental Tapestry / Carpet", noteZh: "皇室作坊耗费数年手工织造的巨型墙面挂毯，动辄 3~5 米宽，在盲斗中拥有碾压级巨型血量。", noteEn: "Massive hand-woven royal wall tapestry spanning several meters, providing colossal HP in battle." },
  { re: /\b(dress|gown|robe|kimono|coat|jacket|tunic|vest|waistcoat|cloak|shawl|corset|hat|bonnet|shoe|slipper|boot|glove|fan)\b/i, icon: "👘", zh: "历史宫廷服饰 / 织物", en: "Historic Costume & Attire", noteZh: "历经百年保存至今的贵族礼服、和服、束腰外衣或配饰，见证特定时代的裁剪美学与丝织技艺。", noteEn: "Preserved period garment or court accessory showcasing historical tailoring and fine textiles." },
  { re: /\b(textile|embroider|lace|velvet|silk|brocade|sampler|fabric)\b/i, icon: "🪡", zh: "珍稀织锦 / 刺绣残片", en: "Woven Textile / Embroidery", noteZh: "古代丝绸、天鹅绒或金线刺绣织物，哪怕只是巴掌大的残片也能还原失传的染料与纹样工艺。", noteEn: "Fine historic silk, brocade, or embroidered cloth preserving centuries-old weaving patterns." },
  { re: /\b(ring|earring|necklace|bracelet|brooch|pendant|crown|diadem|tiara|cameo|intaglio|jewel|medallion|pin)\b/i, icon: "💍", zh: "古董珠宝首饰", en: "Antique Fine Jewelry", noteZh: "以黄金、宝石、珐琅或贝雕打造的宫廷与随葬首饰，精巧细腻、暴击率极高。", noteEn: "Delicate gold, gem, or enamel personal adornment — compact size translates to lethal crit rate." },
  { re: /\b(seal|stamp|cylinder seal|signet)\b/i, icon: "🔖", zh: "古代滚印 / 印章", en: "Ancient Cylinder / Stamp Seal", noteZh: "古代美索不达米亚、埃及或东亚用于签署契约与封存货物的随身印信，虽仅数厘米却镌刻微型史诗。", noteEn: "Personal seal rolled or stamped onto clay to authenticate trade goods and royal decrees." },
  { re: /\b(coin|token|medal)\b/i, icon: "🪙", zh: "古代钱币 / 纪念章", en: "Historic Coin / Medallion", noteZh: "古代帝国发行的金银铜铸币或纪念章，方寸之间刻着君主侧面像与神兽徽章。", noteEn: "Struck metal currency or commemorative medallion bearing ancient rulers and civic emblems." },
  { re: /\b(netsuke|inro|ojime)\b/i, icon: "🎎", zh: "日本江户根付 / 印笼", en: "Edo-Period Netsuke / Inrō", noteZh: "日本江户时代系在和服腰带上的微型雕刻挂坠与漆器药盒，堪称掌心里的微雕艺术巅峰。", noteEn: "Miniature Japanese carved toggle or lacquered belt case worn with kimono during the Edo period." },
  { re: /\b(vase|amphora|krater|kylix|jar|urn|bottle|pitcher|jug|ewer|teapot|bowl|cup|dish|plate|goblet|chalice|beaker|flask|pot|vessel|censer|basin)\b/i, icon: "🏺", zh: "古代陶瓷 / 金属礼器", en: "Historic Vessel / Ceramics", noteZh: "用于盛酒、祭祀、插花或宫廷宴饮的彩陶、青瓷、青铜或银质器皿，纹饰蕴含丰富神话故事。", noteEn: "Ceremonial or banquet vessel crafted in painted pottery, porcelain, glass, or hammered bronze." },
  { re: /\b(piano|harpsichord|violin|lute|harp|flute|oboe|horn|trumpet|drum|guitar|organ|lyre|zither|bell|gong|whistle)\b/i, icon: "🎵", zh: "古董乐器", en: "Historic Musical Instrument", noteZh: "曾在宫廷沙龙或仪式中奏响的珍稀古乐器，融合声学工艺与繁复彩绘木雕装饰。", noteEn: "Rare period musical instrument combining acoustic engineering with fine decorative woodwork." },
  { re: /\b(watch|clock|sundial|astrolabe|compass)\b/i, icon: "🕰️", zh: "古董钟表 / 精密仪器", en: "Antique Timepiece / Instrument", noteZh: "文艺复兴至 19 世纪制表大师手工打造的机械怀表、座钟或天文测绘仪。", noteEn: "Hand-crafted mechanical timepiece or astronomical instrument from early master workshops." },
  { re: /\b(chair|table|cabinet|chest|desk|bed|bench|mirror|lamp|chandelier|sconce|screen)\b/i, icon: "🪑", zh: "古典家具 / 宫廷陈设", en: "Period Furniture & Decor", noteZh: "欧洲宫殿或东方府邸的雕花硬木家具与室内陈设，体格庞大、气场沉稳。", noteEn: "Ornate aristocratic furniture or architectural furnishing crafted for grand halls." },
  { re: /\b(box|casket|snuffbox|case|coffer)\b/i, icon: "🧰", zh: "珍宝盒 / 鼻烟盒", en: "Ornate Box / Casket", noteZh: "贵族用来收纳珠宝、香料或私密信件的漆器、珐琅或金银嵌宝小盒。", noteEn: "Precious lacquered, enameled, or jeweled box made to safeguard valuables and keepsakes." },
  { re: /\b(mask|headgear|headdress)\b/i, icon: "🎭", zh: "仪典面具 / 头饰", en: "Ceremonial Mask / Headdress", noteZh: "用于宗教祭祀、戏剧演出或随葬仪式的神圣面具，承载古人对神灵与祖先的敬畏。", noteEn: "Ritual, theatrical, or funerary mask embodying mythic spirits and ancestral power." },
  { re: /\b(painting|portrait|landscape|scroll|fresco|miniature|altarpiece|canvas)\b/i, icon: "🖼️", zh: "馆藏绘画 / 卷轴画作", en: "Fine Art Painting / Scroll", noteZh: "油画、水墨卷轴或手抄本细密画，定格了历史上真实的风景、贵族容貌与宗教瞬间。", noteEn: "Masterwork oil painting, ink scroll, or illuminated miniature capturing history in pigment." },
  { re: /\b(print|etching|engraving|woodcut|lithograph|drawing|sketch|photograph|album|book|manuscript|page|folio)\b/i, icon: "📜", zh: "版画 / 手稿 / 珍本纸品", en: "Print, Drawing or Manuscript", noteZh: "铜版画、浮世绘木刻、大师素描或早期摄影作品，是人类艺术史与文献史的珍贵切片。", noteEn: "Woodblock print, etching, master drawing, or historic manuscript page on paper or vellum." },
  { re: /\b(fragment|shard|sherd|tile|plaque|panel|capital|column)\b/i, icon: "🧩", zh: "古建筑 / 文物残片", en: "Architectural / Artifact Fragment", noteZh: "从古老神庙、宫殿或古城遗址出土的釉面砖、石刻或构件残片，虽历经千年风霜仍光彩不减。", noteEn: "Surviving architectural tile, carved plaque, or excavated artifact fragment from ancient sites." },
];

/**
 * 按文物真实年份给出直观的东西方历史时代锚点
 */
export function getEraContext(year, lang = "zh") {
  const y = Number(year);
  if (!Number.isFinite(y)) {
    return lang === "zh" ? "历史年代考证中" : "Historic period";
  }
  if (y < -2000) return lang === "zh" ? "远古文明初期（古埃及古王国 / 华夏龙山时期）" : "Early Bronze Age & Old Kingdom Egypt";
  if (y < -1046) return lang === "zh" ? "青铜盛世（古埃及新王国 / 中国商朝同期）" : "Bronze Age Heights (New Kingdom Egypt / Shang Era)";
  if (y < -221) return lang === "zh" ? "轴心时代（古希腊城邦 / 中国春秋战国同期）" : "Classical Antiquity (Ancient Greece / Warring States)";
  if (y < 220) return lang === "zh" ? "帝国时代（古罗马帝国 / 中国秦汉同期）" : "Imperial Era (Roman Empire / Han Dynasty)";
  if (y < 618) return lang === "zh" ? "古典晚期（拜占庭兴起 / 魏晋南北朝同期）" : "Late Antiquity & Early Byzantine Era";
  if (y < 960) return lang === "zh" ? "丝路黄金期（伊斯兰黄金时代 / 中国盛唐同期）" : "Silk Road Golden Age (Tang & Early Islamic Era)";
  if (y < 1368) return lang === "zh" ? "中世纪风华（欧洲哥特时代 / 中国宋元同期）" : "High Middle Ages (Gothic Europe / Song–Yuan Era)";
  if (y < 1644) return lang === "zh" ? "文艺复兴与大航海（欧洲文艺复兴 / 中国明代同期）" : "Renaissance & Age of Discovery (Ming Era)";
  if (y < 1800) return lang === "zh" ? "巴洛克与启蒙时代（日本江户 / 中国清初盛世）" : "Baroque, Rococo & Edo Period";
  if (y < 1880) return lang === "zh" ? "19 世纪工业革命与浪漫主义时期" : "19th-Century Industrial & Romantic Era";
  return lang === "zh" ? "世纪之交（印象派与现代艺术黎明期）" : "Turn of the Century & Early Modern Era";
}

/**
 * 把抽象的厘米尺寸翻译成一看就懂的生活化参照
 */
export function getScaleComparison(cm, lang = "zh") {
  const n = Math.max(0.1, Number(cm) || 10);
  if (n < 2) {
    return {
      icon: "🫐",
      shortZh: "比硬币还小（约一颗蓝莓）",
      shortEn: "Smaller than a coin (~blueberry size)",
      guardRatio: `${Math.round(175 / n)}× smaller than a 175cm guard`,
      guardRatioZh: `只有 175cm 博物馆保安的 1/${Math.round(175 / n)}`,
    };
  }
  if (n < 5) {
    return {
      icon: "💍",
      shortZh: "约一根指节大小（可藏在掌心）",
      shortEn: "Thumb-sized (fits inside your palm)",
      guardRatio: `${Math.round(175 / n)}× smaller than a guard`,
      guardRatioZh: `大约一根拇指指节长`,
    };
  }
  if (n < 15) {
    return {
      icon: "📱",
      shortZh: "约一部智能手机大小（掌心件）",
      shortEn: "Smartphone-sized (Palm class)",
      guardRatio: "Fits easily in one hand",
      guardRatioZh: "单手可托起（触发掌心件高速暴击）",
    };
  }
  if (n < 35) {
    return {
      icon: "💻",
      shortZh: "约一台笔记本电脑大小",
      shortEn: "Laptop / textbook sized",
      guardRatio: "Tabletop display piece",
      guardRatioZh: "桌面级展柜藏品（均衡中型件）",
    };
  }
  if (n < 60) {
    return {
      icon: "🎒",
      shortZh: "约一个登机旅行箱大小",
      shortEn: "Carry-on suitcase sized",
      guardRatio: "Substantial pedestal artifact",
      guardRatioZh: "独立展台级藏品（中型件上限）",
    };
  }
  if (n < 140) {
    return {
      icon: "🧍",
      shortZh: "接近成年人半身到胸口高度（巨物）",
      shortEn: "Waist-to-chest height of an adult (Giant)",
      guardRatio: `${Math.round((n / 175) * 100)}% of a 175cm guard's height`,
      guardRatioZh: `达到 175cm 夜班保安身高的 ${Math.round((n / 175) * 100)}%`,
    };
  }
  if (n < 240) {
    return {
      icon: "🏛️",
      shortZh: "与成年保安等高甚至更高！（镇馆巨像）",
      shortEn: "Human-scale or taller than a 175cm guard!",
      guardRatio: `${(n / 175).toFixed(1)}× a 175cm night guard`,
      guardRatioZh: `相当于 175cm 博物馆保安的 ${(n / 175).toFixed(1)} 倍高`,
    };
  }
  return {
    icon: "🦖",
    shortZh: "堪比一层楼高的巨无霸文物！",
    shortEn: "Room-spanning monumental giant!",
    guardRatio: `${(n / 175).toFixed(1)}× taller than a 175cm guard!`,
    guardRatioZh: `相当于 175cm 博物馆保安的 ${(n / 175).toFixed(1)} 倍，妥妥镇馆巨兽！`,
  };
}

/**
 * 解码卡片 flags 位掩码为可读的战斗羁绊与藏品特质标签
 */
export function decodeTraitTags(card, lang = "zh") {
  const f = Number(card?.flags) || 0;
  const zh = lang === "zh";
  const tags = [];
  if (card?.iconic) tags.push({ icon: "⭐", text: zh ? "大都会镇馆名作" : "Met Iconic Highlight", gold: true });
  if (f & (1 << 3)) tags.push({ icon: "⚔️", text: zh ? "武器武装" : "Weaponry" });
  if (f & (1 << 11)) tags.push({ icon: "🗡️", text: zh ? "利刃佩剑" : "Bladed" });
  if (f & (1 << 4)) tags.push({ icon: "👘", text: zh ? "服饰织物" : "Costume/Textile" });
  if (f & (1 << 5)) tags.push({ icon: "🐾", text: zh ? "动物瑞兽" : "Animal Motif" });
  if (f & (1 << 6)) tags.push({ icon: "🐱", text: zh ? "猫科猛兽" : "Feline" });
  if (f & (1 << 7)) tags.push({ icon: "🏺", text: zh ? "器皿礼器" : "Vessel" });
  if (f & (1 << 8)) tags.push({ icon: "👤", text: zh ? "人物肖像" : "Portrait/Figure" });
  if (f & (1 << 9)) tags.push({ icon: "👑", text: zh ? "金银珍宝" : "Gold/Treasure" });
  if (f & (1 << 10)) tags.push({ icon: "🎵", text: zh ? "古董乐器" : "Musical" });
  if (f & (1 << 0)) tags.push({ icon: "🧩", text: zh ? "古物残片" : "Fragment" });
  return tags;
}

/**
 * 0ms 生成任意藏品的双语白话百科解读（无需联网即可 100% 覆盖 24,081 件文物）
 */
export function describeArtifact(card, lang = "zh") {
  const title = String(card?.short_title || card?.title || "Museum Artifact");
  const dept = String(card?.department || "");
  const deptZh = deptLabel(dept, "zh");
  const cm = Number(card?.max_dim_cm) || 0;
  const year = Number(card?.year);
  const scale = getScaleComparison(cm, lang);
  const era = getEraContext(year, lang);

  let matched = ARTIFACT_LEXICON.find((item) => item.re.test(title));
  if (!matched) {
    // 按所属馆藏部门做精准兜底分类
    if (/Egyptian/i.test(dept)) matched = { icon: "🏺", zh: "古埃及珍藏文物", en: "Ancient Egyptian Artifact", noteZh: "出土或传承自尼罗河文明的古埃及器物，承载法老时代的信仰与工艺。", noteEn: "Historic artifact from Nile civilization reflecting Pharaonic craftsmanship." };
    else if (/Arms/i.test(dept)) matched = { icon: "🛡️", zh: "武器与盔甲藏品", en: "Arms & Armor Piece", noteZh: "来自大都会著名的武器盔甲部，展现古代欧洲、中东或东亚的精湛锻造技艺。", noteEn: "From The Met's renowned Arms and Armor galleries." };
    else if (/Asian/i.test(dept)) matched = { icon: "🏯", zh: "亚洲艺术珍品", en: "Asian Art Treasure", noteZh: "出自东亚、南亚或东南亚传统工匠之手，体现东方器物与书画审美。", noteEn: "Fine Asian artwork showcasing centuries of Eastern craft and tradition." };
    else if (/Costume/i.test(dept)) matched = { icon: "👘", zh: "历史服饰珍藏", en: "Costume Institute Piece", noteZh: "收藏于大都会服装学院的经典历史服饰，还原往昔贵族与市井风尚。", noteEn: "Historic fashion artifact preserved by The Met's Costume Institute." };
    else if (/Greek and Roman/i.test(dept)) matched = { icon: "🏛️", zh: "古希腊罗马文物", en: "Classical Greek/Roman Piece", noteZh: "地中海古典文明遗存，见证古希腊与古罗马的雕塑、陶艺与日常生活。", noteEn: "Classical Mediterranean artifact from ancient Greece or Rome." };
    else if (/Islamic/i.test(dept)) matched = { icon: "🕌", zh: "伊斯兰艺术瑰宝", en: "Islamic Art Masterwork", noteZh: "以几何纹样、书法装饰与精细金属/釉陶工艺著称的丝路文明珍品。", noteEn: "Masterwork featuring geometric arabesques, calligraphy, and Silk Road craft." };
    else if (/Musical/i.test(dept)) matched = { icon: "🎵", zh: "世界古董乐器", en: "Historic Musical Instrument", noteZh: "来自世界各地的珍稀古乐器，融合民族音乐文化与手工木雕/漆艺。", noteEn: "Rare historic instrument uniting world music traditions with fine craft." };
    else matched = { icon: "🏛️", zh: "大都会馆藏文物", en: "Met Museum Artifact", noteZh: "美国纽约大都会艺术博物馆开放获取（CC0）真实馆藏珍品。", noteEn: "Authentic public-domain Open Access collection item from The Metropolitan Museum of Art." };
  }

  const combatRoleZh = cm < 15
    ? "🦶 掌心刺客型：体积袖珍带来超高暴击率，遇到 10 倍以上巨型文物触发「钻缝修脚」暴力反杀！"
    : cm >= 60
      ? "🗿 巨型重装坦克：凭真实庞大体积换来厚实血量，正面碾压中型件，但需提防微型掌心件暴击偷袭！"
      : "⚖️ 均衡中坚型：面板扎实克制掌心刺客，遇到巨像时可配合「展台调包」或羁绊借力打力。";
  const combatRoleEn = cm < 15
    ? "🦶 Palm Assassin: Tiny physical scale grants lethal CRIT and triggers Ankle-Breaker upsets against 10× giants!"
    : cm >= 60
      ? "🗿 Colossus Tank: Massive real-world size translates into huge HP that crushes mid-size pieces — watch out for tiny crit bugs!"
      : "⚖️ Balanced Bruiser: Counters palm-sized assassins cleanly and shines with Act 2 synergies and tactics.";

  const shortTagZh = `${matched.icon} ${matched.zh}`;
  const shortTagEn = `${matched.icon} ${matched.en}`;

  const summaryZh = `${matched.zh}，现藏于大都会博物馆「${deptZh || "综合展馆"}」，创作于${yearLabel(card?.year_display || year, "zh")}（${era}）。${matched.noteZh}`;
  const summaryEn = `${matched.en} from The Met's ${dept || "collection"}, dated ${yearLabel(card?.year_display || year, "en")} (${era}). ${matched.noteEn}`;

  return {
    icon: matched.icon,
    typeZh: matched.zh,
    typeEn: matched.en,
    shortTagZh,
    shortTagEn,
    scale,
    era,
    summaryZh,
    summaryEn,
    combatRoleZh,
    combatRoleEn,
    traits: decodeTraitTags(card, lang),
    metUrl: card?.object_id ? `https://www.metmuseum.org/art/collection/search/${card.object_id}` : "",
  };
}

/**
 * 异步按需拉取大都会官方公开 CC0 API 详细字段（带缓存与 3.5 秒超时，离线/超时静默降级绝不报错）
 */
async function fetchMetOfficialDetail(objectId) {
  const oid = Number(objectId);
  if (!oid || oid <= 0) return null;
  if (MET_API_CACHE.has(oid)) return MET_API_CACHE.get(oid);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${oid}`, {
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const clean = {
      title: data.title || "",
      objectName: data.objectName || "",
      culture: data.culture || data.country || "",
      period: [data.period, data.dynasty].filter(Boolean).join(" · "),
      medium: data.medium || "",
      dimensions: data.dimensions || "",
      classification: data.classification || "",
      galleryNumber: data.GalleryNumber || "",
      artistDisplay: data.artistDisplayName || "",
      artistBio: data.artistDisplayBio || "",
      objectURL: data.objectURL || `https://www.metmuseum.org/art/collection/search/${oid}`,
    };
    MET_API_CACHE.set(oid, clean);
    return clean;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const PERK_FULL_DESC = {
  ancient_aura: { zh: "年代比对手更古老时，造成伤害 +10%（3★大师：+15%）", en: "If older than opponent: +10% DMG (3★: +15%)" },
  shatter_thorns: { zh: "每回合受击时向对手反弹 15% 碎裂伤害（3★大师：22%）", en: "Reflect 15% of incoming hit damage (3★: 22%)" },
  bronze_echo: { zh: "器身青铜加固，最大生命额外 +10%（3★大师：+16%）", en: "+10% Max HP reinforcement (3★: +16%)" },
  silk_step: { zh: "每回合闪避率额外 +7%（3★大师：+11%）", en: "+7% Dodge chance every round (3★: +11%)" },
  imperial_edge: { zh: "暴击率额外 +9%（3★大师：+14%）", en: "+9% Crit chance (3★: +14%)" },
  underdog_spark: { zh: "迎战尺寸大于自身的对手时，攻击力 +2（3★大师：+3）", en: "Against larger opponents: +2 ATK (3★: +3)" },
  patina_ward: { zh: "千年包浆护体，受到的所有伤害减免 8%（3★大师：减免 12%）", en: "-8% incoming damage taken (3★: -12%)" },
  first_glint: { zh: "每回合抢先手出击概率额外 +25%（3★大师：+38%）", en: "+25% First-Strike chance each round (3★: +38%)" },
};

const GEAR_FULL_DESC = {
  bubble_wrap: { zh: "首回合受到的伤害减免 45%（专防 1.5cm 刺客开局秒杀）", en: "Round 1 incoming damage -45% (Anti-Assassin)" },
  express_tag: { zh: "第 1 回合 100% 必定抢先手出击，且攻击力 +1", en: "Round 1 guaranteed First-Strike + +1 ATK" },
  jewel_loupe: { zh: "暴击率 +14%，但自身受到伤害 +8%（暴力输出流）", en: "+14% Crit chance, but take +8% damage" },
  wood_crate: { zh: "最大生命上限 +18%，但无法闪避（重装铁桶流）", en: "+18% Max HP, but Dodge disabled (0%)" },
  silica_gel: { zh: "免疫敌方首回合暴击，且全程受到的伤害减免 6%", en: "Immune to Round 1 Crit + -6% damage taken" },
};

const FOIL_OPTIONS = [
  { id: "holo", zh: "🌈 宝可梦全息彩虹 (Rainbow Holo)", en: "🌈 Rainbow Prism Holo" },
  { id: "kintsugi", zh: "✨ 金缮流光 (Kintsugi Gold)", en: "✨ Kintsugi Gold" },
  { id: "xray", zh: "🔬 修复室紫外X光 (Museum UV X-Ray)", en: "🔬 Museum UV X-Ray" },
  { id: "obsidian", zh: "🔮 黑曜石暗金 (Obsidian Void)", en: "🔮 Obsidian Void" },
  { id: "laser", zh: "🚨 防盗红外激光 (Security Laser)", en: "🚨 Security Laser" },
];

const SEAL_STYLE_OPTIONS = [
  { id: "square_zhu", zh: "朱文方印（白底红字）", en: "Vermilion Relief (Square)" },
  { id: "square_bai", zh: "白文方印（红底白字）", en: "Crimson Intaglio (Square)" },
  { id: "oval_gourd", zh: "乾隆御览圆长印", en: "Imperial Oval Seal" },
];

/**
 * 打开全站通用的「🏛️ 文物双语百科档案室 + 🔨 V1.5 镇馆精修与鉴评工坊」弹窗
 * @param {object} card 藏品对象（支持来自图鉴、开箱、展柜、盲斗或午夜鉴宝）
 * @param {object} ctx 应用上下文（lang / openModal / profile / setProfile / render / toast）
 */
export function openArtifactDossierModal(card, ctx) {
  if (!card) return;
  const lang = ctx.lang || "zh";
  const zh = lang === "zh";
  const info = describeArtifact(card, lang);
  const hasStats = Number.isFinite(Number(card.hp)) && Number.isFinite(Number(card.atk));
  const cm = Number(card.max_dim_cm) || 0;
  const guardPct = Math.min(100, Math.max(4, Math.round((cm / 175) * 100)));

  const p = ctx.profile || {};
  const isIndie = Boolean(p.features?.is_indie_v1);
  const iid = Number(card.iid);
  const key = String(iid);
  const isOwned = Array.isArray(p.owned_iids) && p.owned_iids.includes(iid);
  const slab = (isOwned ? p.slabs?.[key] : card.slab) || {};
  const prov = (isOwned ? p.provenance?.[key] : card.provenance) || {};
  const star = Math.max(1, Math.min(3, Number(slab.star) || 1));
  const dupCount = Array.isArray(p.dup_tray) ? p.dup_tray.filter((d) => Number(d?.iid) === iid).length : 0;
  const tierCosts = { N: { 2: 35, 3: 70 }, R: { 2: 45, 3: 90 }, SR: { 2: 75, 3: 150 }, SSR: { 2: 120, 3: 240 }, UR: { 2: 180, 3: 360 } };
  const tierRow = tierCosts[String(card.tier || "N").toUpperCase()] || { 2: 60, 3: 120 };
  const nextStarCost = dupCount > 0 ? 0 : (star === 1 ? tierRow[2] : tierRow[3]);
  const salvageDustByTier = { N: 15, R: 30, SR: 60, SSR: 120, UR: 250 };
  const salvageYield = salvageDustByTier[String(card.tier || "N").toUpperCase()] || 15;
  const inShowcase = Array.isArray(p.showcase?.slots) && p.showcase.slots.some((sl) => Array.isArray(sl) && sl.map(Number).includes(iid));
  const canSalvage = dupCount > 0 || (!inShowcase && (Number(p.owned_count) || 0) > 10);
  const seals = Array.isArray(prov.seals) ? prov.seals.filter((s) => s && s.text) : [];
  const mySeal = seals.find((s) => s.owner_tag === p.short_tag);
  const defaultSealText = mySeal?.text || `${String(p.oopbuy?.name || p.short_tag || "馆长").replace(/[^0-9A-Z\u4e00-\u9fa5]/gi, "").slice(0, 4) || "夜班"}珍藏`;
  const perkInfo = slab.perk && PERK_LABELS[slab.perk] ? PERK_LABELS[slab.perk] : null;
  const gearInfo = slab.gear && GEAR_LABELS[slab.gear] ? GEAR_LABELS[slab.gear] : null;
  const isSlabbed = Boolean(slab.serial && slab.grade);
  const attempts = Number(slab.grade_attempts) || 0;
  const sub = slab.subgrades || null;

  const workshopHtml = isOwned ? `
    <div class="workshop-panel" id="dossierWorkshopBox">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div>
          <div style="font-size:15px;font-weight:950;color:var(--gold)">
            🔨 ${zh ? "镇馆精修与鉴评工坊（单卡养成 · 闪卡封壳 · 乾隆朱印）" : "Curio Restoration, Authority Grading & Collector Seal Workshop"}
          </div>
          <div style="font-size:11.5px;color:var(--muted)">
            ${zh
              ? `当前金粉余额：✨ ${p.dust || 0} · 同款重复卡：${dupCount} 张（可用于 0 金粉免费升星）`
              : `Your Gold Dust: ✨ ${p.dust || 0} · Matching Duplicates: ${dupCount} (0-Dust free star upgrade)`}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${canSalvage ? `
            <button class="btn sec sm" id="btnWsSalvage" title="${zh ? "将未上阵的闲置卡或多余重复卡捐赠回库房换取修复金粉" : "Donate spare card for Gold Dust"}">
              ♻️ ${dupCount > 0 ? (zh ? `分解重复卡 (+${salvageYield}✨)` : `Salvage Dup (+${salvageYield}✨)`) : (zh ? `捐赠闲置卡 (+${salvageYield}✨)` : `Donate Spare (+${salvageYield}✨)`)}
            </button>` : ""}
          <button class="btn blue sm" id="btnWsFlexPoster">
            📸 ${zh ? "导出评级封壳 & 朱印海报 (PNG)" : "Export Slab & Seal Poster (PNG)"}
          </button>
        </div>
      </div>

      <div class="workshop-grid">
        <!-- ① 1★->3★ 镇馆精修升星 & 灵魂词条洗练 -->
        <div class="ws-card">
          <div>
            <div class="ws-card-title">
              <span>🌟 ${zh ? "镇馆精修 & 灵魂词条" : "Star Restoration & Perk"}</span>
              <span class="badge tier-UR">${"★".repeat(star)}${"☆".repeat(3 - star)} (${star}/3★)</span>
            </div>
            <div style="font-size:11.5px;color:#cbd5e1;margin-top:5px;line-height:1.5">
              ${star === 1
                ? (zh ? "当前为 1★ 出土原件。升至 2★ 享 HP+6% / ATK+1 并【解封 1 条文物灵魂词条】！" : "Currently 1★ Raw. Upgrade to 2★ for +6% HP, +1 ATK & unlock an Artifact Perk!")
                : star === 2
                  ? (zh ? "已达 2★ 精修（HP+6% / ATK+1）。升至 3★ 满星享 HP+12% / ATK+2 / 暴击+4% 且词条升为【大师级】！" : "2★ Restored! Upgrade to 3★ MAX for +12% HP, +2 ATK, +4% CRIT & Master Perk!")
                  : (zh ? "🏆 已达 3★ 镇馆满星典藏（HP+12% / ATK+2 / 暴击+4% + 大师级灵魂词条）！" : "🏆 3★ Masterpiece Reached (+12% HP, +2 ATK, +4% CRIT & Master Perk)!")}
            </div>
            ${perkInfo ? `
              <div style="margin-top:7px;padding:6px 8px;background:rgba(168,85,247,.14);border:1px solid rgba(168,85,247,.45);border-radius:7px;font-size:11.5px">
                <div style="font-weight:900;color:#e9d5ff">${perkInfo.icon} ${zh ? `当前灵魂词条：【${perkInfo.zh}】` : `Active Perk: ${perkInfo.en}`} ${star >= 3 ? `<span class="badge tier-UR" style="font-size:9.5px">${zh ? "3★大师" : "MASTER"}</span>` : ""}</div>
                <div style="color:#cbd5e1;margin-top:2px">${esc(zh ? PERK_FULL_DESC[slab.perk]?.zh : PERK_FULL_DESC[slab.perk]?.en)}</div>
              </div>` : ""}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
            ${star < 3 ? `
              <button class="btn sm" id="btnWsStarUp">
                ${dupCount > 0
                  ? (zh ? `🎁 用重复卡免费升 ${star + 1}★ (0金粉)` : `🎁 Free Upgrade to ${star + 1}★ (Use Dup)`)
                  : (zh ? `✨ 升至 ${star + 1}★ (${nextStarCost} 金粉)` : `✨ Upgrade to ${star + 1}★ (${nextStarCost} Dust)`)}
              </button>` : `<span class="badge" style="color:var(--green)">✅ ${zh ? "已满星封顶" : "MAX 3★"}</span>`}
            ${star >= 2 ? `
              <button class="btn sec sm" id="btnWsRerollPerk">
                🔄 ${zh ? "重铸词条 (35 金粉)" : "Reroll Perk (35 Dust)"}
              </button>` : ""}
          </div>
        </div>

        <!-- ② Oopbuy 跨境打包战术配件槽（独立 V1.0 模式自动隐藏） -->
        ${!isIndie ? `
        <div class="ws-card">
          <div>
            <div class="ws-card-title">
              <span>📦 ${zh ? "Oopbuy 跨境打包配件槽" : "Oopbuy Packing Gear Slot"}</span>
              <span class="badge" style="color:#7dd3fc">${gearInfo ? `${gearInfo.icon} ${zh ? gearInfo.zh : gearInfo.en}` : (zh ? "未挂载" : "Empty")}</span>
            </div>
            <div style="font-size:11.5px;color:#cbd5e1;margin-top:5px;line-height:1.5">
              ${gearInfo
                ? esc(zh ? GEAR_FULL_DESC[slab.gear]?.zh : GEAR_FULL_DESC[slab.gear]?.en)
                : (zh ? "为该文物挂载 1 件 Oopbuy 国际物流防护配件，在盲斗/约战房/杯赛/世界 Boss 中生效！" : "Equip 1 Oopbuy international shipping gear for tactical combat bonuses!")}
            </div>
            <select class="input" id="selWsGear" style="margin-top:7px;padding:6px 8px;font-size:12px">
              <option value="bubble_wrap" ${slab.gear === "bubble_wrap" ? "selected" : ""}>🫧 ${zh ? "双层气泡膜（首回合减伤 45% · 防刺客秒杀）" : "Double Bubble Wrap (R1 -45% DMG Taken)"}</option>
              <option value="express_tag" ${slab.gear === "express_tag" ? "selected" : ""}>⚡ ${zh ? "特快优先贴纸（首回合 100% 必先手 + ATK+1）" : "Express Priority Tag (R1 First-Strike + +1 ATK)"}</option>
              <option value="jewel_loupe" ${slab.gear === "jewel_loupe" ? "selected" : ""}>🔍 ${zh ? "30倍鉴宝放大镜（暴击 +14% · 受击 +8%）" : "30x Appraiser Loupe (+14% CRIT, +8% DMG Taken)"}</option>
              <option value="wood_crate" ${slab.gear === "wood_crate" ? "selected" : ""}>🪵 ${zh ? "免熏蒸加固木架（生命 +18% · 无法闪避）" : "Export Wood Crate (+18% Max HP, 0% Dodge)"}</option>
              <option value="silica_gel" ${slab.gear === "silica_gel" ? "selected" : ""}>🧪 ${zh ? "工业防潮干燥剂（免疫首回合暴击 + 减伤 6%）" : "Desiccant Pack (Immune R1 Crit + -6% DMG)"}</option>
              ${slab.gear ? `<option value="none">❌ ${zh ? "卸下当前打包配件（免费）" : "Unequip Gear (Free)"}</option>` : ""}
            </select>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
            <button class="btn sm" id="btnWsEquipGear">
              📦 ${zh ? "打包挂载配件 (50 金粉)" : "Pack & Equip Gear (50 Dust)"}
            </button>
          </div>
        </div>` : ""}

        <!-- ③ 1.0~10.0 权威封壳评级 & 5 款 3D 全息镀层 -->
        <div class="ws-card">
          <div>
            <div class="ws-card-title">
              <span>🏛️ ${zh ? "权威封壳评级 & 3D 闪卡膜" : "Authority Slab Grading & 3D Foil"}</span>
              <span class="badge ${slab.grade_tier === "black_label" ? "tier-UR" : ""}">
                ${isSlabbed ? `${esc(zh ? (slab.grade_title_zh || `GRADE ${slab.grade}`) : (slab.grade_title || `GRADE ${slab.grade}`))} · ${esc(slab.serial)}` : (zh ? "未封壳" : "Raw")}
              </span>
            </div>
            ${sub ? `
              <div class="subgrade-grid" style="margin-top:6px">
                <div><div style="color:var(--muted)">${zh ? "居中" : "CTR"}</div><strong style="color:var(--gold)">${esc(sub.centering)}</strong></div>
                <div><div style="color:var(--muted)">${zh ? "棱角" : "CRN"}</div><strong style="color:var(--gold)">${esc(sub.corners)}</strong></div>
                <div><div style="color:var(--muted)">${zh ? "边缘" : "EDG"}</div><strong style="color:var(--gold)">${esc(sub.edges)}</strong></div>
                <div><div style="color:var(--muted)">${zh ? "表面" : "SRF"}</div><strong style="color:var(--gold)">${esc(sub.surface)}</strong></div>
              </div>` : `
              <div style="font-size:11.5px;color:#cbd5e1;margin-top:5px;line-height:1.45">
                ${zh
                  ? "送检生成全服唯一永久钢印编号（#00001）+ 1.0~10.0 评分！有机会爆出【🏆 黑标 10.0 传世神品】或【💀 战损 1.0 出土孤品】（第 4 次重评 100% 必出黑标 10.0 保底）！"
                  : "Mint global serial (#00001) + 1.0–10.0 Slab Grade! Chase Black Label 10.0 or Battle-Scarred 1.0 (4th regrade guarantees Black Label 10.0)!"}
              </div>`}
            <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:6px;margin-top:7px">
              <select class="input" id="selWsFoil" style="padding:5px 7px;font-size:11.5px">
                ${FOIL_OPTIONS.map((f) => `<option value="${f.id}" ${(slab.foil || "holo") === f.id ? "selected" : ""}>${zh ? f.zh : f.en}</option>`).join("")}
              </select>
              <input class="input" id="inpWsLabel" maxlength="22" placeholder="${zh ? "自定义封壳铭牌" : "Custom Slab Label"}" value="${esc(slab.label || "CURATOR CERTIFIED")}" style="padding:5px 7px;font-size:11.5px" />
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px">
            <button class="btn sm" id="btnWsGradeSlab">
              ${isSlabbed
                ? (zh ? `🎲 重评冲黑标 10.0 (80金粉 · 保底${Math.min(4, attempts + 1)}/4)` : `🎲 Re-Grade Slab (80 Dust · Pity ${Math.min(4, attempts + 1)}/4)`)
                : (zh ? "🏛️ 送检封壳评级 (150 金粉)" : "🏛️ Grade & Slab (150 Dust)")}
            </button>
            ${isSlabbed ? `
              <button class="btn sec sm" id="btnWsSwitchFoil">
                🎨 ${zh ? "换闪膜/铭牌 (25金粉)" : "Switch Foil (25 Dust)"}
              </button>` : ""}
          </div>
        </div>

        <!-- ④ 乾隆式流转藏家鉴藏朱印 & 战痕履历 -->
        <div class="ws-card">
          <div>
            <div class="ws-card-title">
              <span>🏮 ${zh ? "乾隆式流转鉴藏朱印" : "Collector Provenance Seals"}</span>
              <span class="badge" style="color:#fca5a5">
                ${seals.length >= 3 ? (zh ? `📜 ${seals.length}印·传世名器` : `📜 ${seals.length} Seals · Heirloom`) : seals.length ? (zh ? `🏮 已盖 ${seals.length} 印` : `🏮 ${seals.length} Seal(s)`) : (zh ? "尚未钤印" : "Unstamped")}
              </span>
            </div>
            <div style="font-size:11.5px;color:#cbd5e1;margin-top:5px;line-height:1.45">
              ${seals.length
                ? `${zh ? "递藏印谱：" : "Seal Chain: "}${seals.map((s) => `<strong style="color:#fca5a5">「${esc(s.text)}」</strong><span style="color:var(--muted)">(${esc(s.owner_tag)})</span>`).join(" → ")}`
                : (zh ? "在卡面右下角钤盖你的专属朱红方印（首次免费）！通过换卡 /t/ 或赠礼 /g/ 流转给好友时，历任藏家朱印将永久叠印流传！" : "Stamp your red vermilion collector seal on the artwork corner (1st stamp FREE)! Seals stack permanently when traded or gifted!")}
            </div>
            <div style="font-size:11px;color:var(--gold);margin-top:4px">
              💀 ${zh ? `服役战绩：累计击破 ${slab.kills || 0} 场 · 斩落镇馆名作 ${slab.iconic_kills || 0} 件 · 最大反杀尺寸 ${slab.max_slain_cm || 0} cm` : `Battle Ledger: ${slab.kills || 0} Kills · ${slab.iconic_kills || 0} Iconic Kills · Max Slain ${slab.max_slain_cm || 0} cm`}
            </div>
            <div style="display:grid;grid-template-columns:1fr 1.1fr;gap:6px;margin-top:7px">
              <input class="input" id="inpWsSealText" maxlength="6" placeholder="${zh ? "2~6字印文（如：御览之宝）" : "2-6 chars seal text"}" value="${esc(defaultSealText)}" style="padding:5px 7px;font-size:11.5px" />
              <select class="input" id="selWsSealStyle" style="padding:5px 7px;font-size:11.5px">
                ${SEAL_STYLE_OPTIONS.map((st) => `<option value="${st.id}" ${(mySeal?.style || "square_zhu") === st.id ? "selected" : ""}>${zh ? st.zh : st.en}</option>`).join("")}
              </select>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
            <button class="btn sm" id="btnWsStampSeal">
              🏮 ${mySeal
                ? (zh ? "重刻藏家朱印 (20 金粉)" : "Re-carve Seal (20 Dust)")
                : (zh ? "免费钤盖藏家朱印 (0 金粉)" : "Stamp Collector Seal (FREE)")}
            </button>
          </div>
        </div>
      </div>
    </div>` : "";

  ctx.openModal(`
    <div class="dossier-head">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="badge tier-${esc(card.tier || "N")}">${card.iconic ? "⭐ ICONIC " : ""}${esc(card.tier || "N")}</span>
        <span class="badge" style="color:var(--gold);border-color:rgba(245,197,66,.4)">${esc(zh ? info.shortTagZh : info.shortTagEn)}</span>
        <span class="badge">${esc(deptLabel(card.department, lang))}</span>
        ${star >= 2 ? `<span class="badge tier-UR">${"★".repeat(star)} ${star === 3 ? (zh ? "3★满星典藏" : "3★ MASTER") : (zh ? "2★精修" : "2★ RESTORED")}</span>` : ""}
      </div>
      <h3 style="margin:8px 0 2px;font-size:18px;color:#fff">${esc(card.short_title || card.title)}</h3>
      <div style="font-size:12px;color:var(--muted)">
        ${esc(yearLabel(card.year_display || card.year, lang))} · ${esc(info.era)}
        ${card.artist_name ? ` · ${zh ? "作者/工坊" : "Maker"}: ${esc(card.artist_name)}` : ""}
      </div>
    </div>

    <div class="dossier-grid">
      <div class="dossier-photo-box holo-card tier-${esc(card.tier || "N")} ${slabClass(slab)}" style="position:relative">
        ${slabHeaderHtml(slab)}
        <div class="card-img-wrap" style="position:relative">
          <img src="${esc(card.img_url)}" alt="${esc(card.short_title || "")}" />
          ${cardSealsOverlayHtml(prov)}
        </div>
        ${cardEnhancementPillsHtml(slab, lang)}
        <div class="dossier-scale-bar">
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px">
            <span style="color:var(--gold);font-weight:800">${info.scale.icon} ${zh ? "真实最大尺寸" : "Real Max Size"}：${fmtCm(cm)}</span>
            <span style="color:var(--muted)">${esc(zh ? info.scale.guardRatioZh : info.scale.guardRatio)}</span>
          </div>
          <div style="height:6px;background:#0a0f1a;border-radius:999px;overflow:hidden;border:1px solid #263149">
            <div style="height:100%;width:${guardPct}%;background:linear-gradient(90deg,#60a5fa,#f5c542)"></div>
          </div>
          <div style="font-size:11px;color:#cbd5e1;margin-top:5px">
            ${zh ? `💡 直观大小：${info.scale.shortZh}` : `💡 Real-world scale: ${info.scale.shortEn}`}
          </div>
        </div>
      </div>

      <div class="dossier-info-col">
        <div class="dossier-section">
          <div class="dossier-sec-title">📖 ${zh ? "策展人白话导览（这件文物是啥？）" : "Curator's Field Guide"}</div>
          <p style="margin:0;font-size:13px;line-height:1.6;color:#e2e8f0">
            ${esc(zh ? info.summaryZh : info.summaryEn)}
          </p>
        </div>

        <div class="dossier-section" id="dossierMetLive">
          <div class="dossier-sec-title">🏛️ ${zh ? "大都会博物馆官方原始档案" : "The Met Official Archive"}</div>
          <div style="font-size:12px;color:var(--muted);line-height:1.6">
            <div><strong>${zh ? "馆藏编号" : "Met Object ID"}:</strong> #${esc(card.object_id || card.iid)}</div>
            <div><strong>${zh ? "馆藏来源" : "Credit Line"}:</strong> ${esc(card.credit_line || "The Metropolitan Museum of Art Open Access (CC0)")}</div>
            <div id="dossierLiveExtra" style="margin-top:4px;color:#93c5fd;font-size:11px">
              ${card.object_id ? (zh ? "⏳ 正在尝试同步大都会官网原始材质与产地详情…" : "⏳ Checking The Met API for medium & culture details…") : ""}
            </div>
          </div>
        </div>

        <div class="dossier-section">
          <div class="dossier-sec-title">⚔️ ${zh ? "盲斗定位与羁绊特质" : "Battle Profile & Traits"}</div>
          ${hasStats ? `
            <div class="stat-strip" style="margin-bottom:8px">
              <span class="st-hp">❤️ HP ${card.hp}${star >= 2 ? ` <small style="color:var(--gold)">(+${star === 3 ? "12%" : "6%"})</small>` : ""}</span>
              <span class="st-atk">⚔️ ATK ${card.atk}${star >= 2 ? ` <small style="color:var(--gold)">(+${star === 3 ? "2" : "1"})</small>` : ""}</span>
              <span class="st-crit">⚡ CRIT ${card.crit}%${star >= 3 ? ` <small style="color:var(--gold)">(+4%)</small>` : ""}</span>
            </div>` : ""}
          ${cardCombatHintHtml(card, lang)}
          <div style="font-size:12px;color:#cbd5e1;margin-bottom:8px;line-height:1.5">
            ${esc(zh ? info.combatRoleZh : info.combatRoleEn)}
          </div>
          ${info.traits.length ? `
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${info.traits.map((tr) => `<span class="badge ${tr.gold ? "tier-UR" : ""}" style="font-size:11px">${tr.icon} ${esc(tr.text)}</span>`).join("")}
            </div>` : ""}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
          <button type="button" class="btn sm" id="btnDossierShareCard">
            🔗 ${zh ? "分享这张藏品卡片给好友 (/c/)" : "Share Artifact Card (/c/)"}
          </button>
          ${info.metUrl ? `
            <a class="btn sec sm" href="${esc(info.metUrl)}" target="_blank" rel="noopener" style="text-decoration:none">
              🌐 ${zh ? "前往大都会博物馆官网查阅原档 ↗" : "View Official Record on MetMuseum.org ↗"}
            </a>` : ""}
        </div>
      </div>
    </div>
    ${workshopHtml}
  `, (box) => {
    box.classList.add("modal-wide");

    const btnShareCard = box.querySelector("#btnDossierShareCard");
    if (btnShareCard) {
      btnShareCard.onclick = async () => {
        const sender = encodeURIComponent((ctx.profile?.oopbuy?.name || ctx.profile?.short_tag || "Curator").slice(0, 24));
        const refQ = ctx.profile?.ref_code ? `&ref=${encodeURIComponent(ctx.profile.ref_code)}` : "";
        const shareUrl = `${location.origin}/c/${iid}?from=${sender}${refQ}`;
        const text = zh
          ? `🏛️ 来看看我的大都会奇珍【${card.tier || "R"}】${card.short_title || card.title}！点开免登录免费撬 4 箱抽同款：${shareUrl}`
          : `🏛️ Check out my Met artifact [${card.tier || "R"}] ${card.short_title || card.title}! Open 4 free crates: ${shareUrl}`;
        try { await navigator.clipboard.writeText(text); } catch {}
        ctx.toast?.(zh ? `🔗 单卡分享短链已复制！好友点开即可围观并免费撬 4 箱` : `🔗 Artifact share link copied!`);
      };
    }

    const runWsAction = async (payload, toastZh, toastEn) => {
      const res = await apiPost("/api/v1/workshop", { iid, ...payload });
      if (!res.ok) {
        ctx.toast?.(res.data?.error || "Action failed");
        return;
      }
      if (res.data.profile && ctx.setProfile) {
        ctx.setProfile(res.data.profile);
      }
      playJackpot(true);
      ctx.toast?.(zh ? toastZh(res.data) : toastEn(res.data));
      if (typeof ctx.render === "function") ctx.render();
      openArtifactDossierModal(card, ctx);
    };

    const btnStar = box.querySelector("#btnWsStarUp");
    if (btnStar) {
      btnStar.onclick = () => runWsAction(
        { action: "star_up" },
        (d) => `🌟 精修成功！已升至 ${d.star}★，激活灵魂词条【${d.perk?.name_zh || d.perk?.name || ""}】！`,
        (d) => `🌟 Upgraded to ${d.star}★! Unlocked Perk: ${d.perk?.name || ""}!`
      );
    }

    const btnReroll = box.querySelector("#btnWsRerollPerk");
    if (btnReroll) {
      btnReroll.onclick = () => runWsAction(
        { action: "reroll_perk" },
        (d) => `🔄 词条重铸完成！获得新灵魂词条【${d.perk?.name_zh || ""}】！`,
        (d) => `🔄 Re-forged Perk: ${d.perk?.name || ""}!`
      );
    }

    const btnGear = box.querySelector("#btnWsEquipGear");
    if (btnGear) {
      btnGear.onclick = () => {
        const gearVal = box.querySelector("#selWsGear")?.value || "bubble_wrap";
        runWsAction(
          { action: "equip_gear", gear: gearVal },
          (d) => d.gear ? `📦 已为该文物打包挂载【${d.gear.name_zh}】！` : "📦 已卸下打包配件",
          (d) => d.gear ? `📦 Equipped ${d.gear.name}!` : "📦 Gear unequipped"
        );
      };
    }

    const btnSlab = box.querySelector("#btnWsGradeSlab");
    if (btnSlab) {
      btnSlab.onclick = () => {
        const foilVal = box.querySelector("#selWsFoil")?.value || "holo";
        const labelVal = box.querySelector("#inpWsLabel")?.value || "CURATOR CERTIFIED";
        runWsAction(
          { action: "grade_slab", foil: foilVal, label: labelVal },
          (d) => `🏛️ 鉴评出炉！${d.slab?.grade_title_zh || d.slab?.grade} · 全服编号 ${d.slab?.serial}！`,
          (d) => `🏛️ Slab Graded! ${d.slab?.grade_title || d.slab?.grade} · Serial ${d.slab?.serial}!`
        );
      };
    }

    const btnFoil = box.querySelector("#btnWsSwitchFoil");
    if (btnFoil) {
      btnFoil.onclick = () => {
        const foilVal = box.querySelector("#selWsFoil")?.value || "holo";
        const labelVal = box.querySelector("#inpWsLabel")?.value || "CURATOR CERTIFIED";
        runWsAction(
          { action: "switch_foil", foil: foilVal, label: labelVal },
          (d) => `🎨 已更换 3D 闪膜为【${d.slab?.foil_name}】！`,
          (d) => `🎨 Switched 3D Foil to ${d.slab?.foil_name}!`
        );
      };
    }

    const btnSeal = box.querySelector("#btnWsStampSeal");
    if (btnSeal) {
      btnSeal.onclick = () => {
        const textVal = box.querySelector("#inpWsSealText")?.value || defaultSealText;
        const styleVal = box.querySelector("#selWsSealStyle")?.value || "square_zhu";
        runWsAction(
          { action: "stamp_seal", seal_text: textVal, seal_style: styleVal },
          (d) => `🏮 钤印成功！「${d.seal?.text}」朱红鉴藏印已永久盖在卡面！`,
          (d) => `🏮 Stamped Collector Seal "${d.seal?.text}" onto card!`
        );
      };
    }

    const btnFlex = box.querySelector("#btnWsFlexPoster");
    if (btnFlex) {
      btnFlex.onclick = () => openSlabFlexModal(card, slab, prov, ctx);
    }

    const btnSalvage = box.querySelector("#btnWsSalvage");
    if (btnSalvage) {
      btnSalvage.onclick = async () => {
        const res = await apiPost("/api/v1/workshop", { iid, action: "salvage_card" });
        if (!res.ok) {
          ctx.toast?.(res.data?.error || "Salvage failed");
          return;
        }
        if (res.data.profile && ctx.setProfile) ctx.setProfile(res.data.profile);
        ctx.toast?.(
          zh
            ? `♻️ 已${res.data.from_duplicate ? "分解重复卡" : "捐赠闲置卡"}，获得 +${res.data.dust_gained} 修复金粉！`
            : `♻️ Salvaged for +${res.data.dust_gained} Gold Dust!`
        );
        if (typeof ctx.render === "function") ctx.render();
        if (res.data.from_duplicate) {
          openArtifactDossierModal(card, ctx);
        } else {
          ctx.closeModal?.();
        }
      };
    }

    if (!card.object_id) return;
    fetchMetOfficialDetail(card.object_id).then((live) => {
      const slot = box.querySelector("#dossierLiveExtra");
      if (!slot) return;
      if (!live) {
        slot.textContent = zh
          ? "已展示本地离线馆藏档案（点击下方按钮可直达大都会官网高清原页）"
          : "Showing cached archive (click below for full record on MetMuseum.org)";
        slot.style.color = "var(--muted)";
        return;
      }
      const rows = [];
      if (live.culture) rows.push(`<div><strong>${zh ? "文明 / 产地" : "Culture / Origin"}:</strong> ${esc(live.culture)}</div>`);
      if (live.period) rows.push(`<div><strong>${zh ? "朝代 / 时期" : "Period / Dynasty"}:</strong> ${esc(live.period)}</div>`);
      if (live.medium) rows.push(`<div><strong>${zh ? "材质与工艺" : "Medium"}:</strong> ${esc(live.medium)}</div>`);
      if (live.dimensions) rows.push(`<div><strong>${zh ? "实测尺寸原文" : "Dimensions"}:</strong> ${esc(live.dimensions)}</div>`);
      if (live.galleryNumber) rows.push(`<div><strong>${zh ? "纽约展厅位置" : "Met Gallery"}:</strong> Gallery ${esc(live.galleryNumber)}</div>`);
      if (rows.length) {
        slot.style.color = "#dbeafe";
        slot.style.marginTop = "6px";
        slot.innerHTML = rows.join("");
      } else {
        slot.remove();
      }
    });
  });
}
