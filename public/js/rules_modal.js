// 菜单「玩法说明 / How to Play」双模式手册：
// - V1.0 独立模式（indie_v1）：午夜鉴宝 / 世界巡展 / 策展册与光环 / 溯源与恢复码 4 栏精简暗黑博物馆指南
// - 全功能模式（full）：保留原展柜盲斗 5 栏手册兼容

const INDIE_TABS = [
  { id: "appraisal", zh: "午夜鉴宝", en: "Midnight Appraisal" },
  { id: "tour", zh: "世界巡展", en: "World Tour Run" },
  { id: "exhibits", zh: "策展册与光环", en: "Exhibits & Wings" },
  { id: "provenance", zh: "溯源与云存档", en: "Provenance & Save" },
];

const FULL_TABS = [
  { id: "card", zh: "卡片解剖", en: "Card Guide" },
  { id: "combat", zh: "克制与胜负", en: "Combat Rules" },
  { id: "appraisal", zh: "午夜鉴宝", en: "Appraisal" },
  { id: "tour", zh: "世界巡展", en: "World Tour" },
  { id: "provenance", zh: "溯源与存档", en: "Save & Safety" },
];

function renderIndieBody(tabId, zh) {
  if (tabId === "appraisal") {
    return zh ? `
      <div class="rm-section">
        <h4>1. 10 秒真文物盲估（免登录 · 无限畅玩）</h4>
        <ul>
          <li>每题从纽约大都会艺术博物馆（The Met）24,081 件真实 CC0 公版馆藏中随机抽取两件，隐藏<strong>真实物理尺寸（cm）</strong>与<strong>历史创作年份</strong>。</li>
          <li>每题限时 <strong>10 秒</strong>（服务端硬校验超时，防止查表作弊），凭直觉判断哪一件更巨型或更古老。</li>
          <li>答对后计时自动暂停，你可以从容查阅两件文物的历史百科与原馆档案，再决定<strong>「见好就收」</strong>落袋金粉，或继续冲下一题让奖池翻倍。</li>
        </ul>
      </div>
      <div class="rm-section">
        <h4>2. 每日 3 轮计奖 + 无限自由挑战</h4>
        <ul>
          <li><strong>每日计奖轮次（3 轮/日，UTC+8 00:00 重置）</strong>：计入「鉴宝最高连胜榜」，可提取阶梯修复金粉，且 <strong>5 连胜送 +1 免费木箱、10 连胜送 +1 高闪红木箱</strong>。</li>
          <li><strong>无限自由模式</strong>：3 轮计奖用完后永不锁体力，可无限次继续挑战个人最高自由连胜并导出 3:4 对比战报图分享。</li>
        </ul>
      </div>
    ` : `
      <div class="rm-section">
        <h4>1. 10-Second Real Artifact Blitz (Zero Login · Unlimited Play)</h4>
        <ul>
          <li>Every round pits two real public-domain artifacts from The Met's 24,081-piece Open Access archive against each other with <strong>physical size (cm)</strong> and <strong>date of origin</strong> hidden.</li>
          <li>You have <strong>10 seconds</strong> (server-enforced anti-lookup clock) to judge which artifact is physically larger or historically older.</li>
          <li>Between rounds the clock pauses so you can inspect full museum dossiers, then choose to <strong>Cash Out</strong> safely or push your streak for a bigger pot.</li>
        </ul>
      </div>
      <div class="rm-section">
        <h4>2. Three Daily Ranked Runs + Unlimited Free Play</h4>
        <ul>
          <li><strong>First 3 Daily Runs (resets 00:00 UTC+8)</strong>: Count toward the Global Streak Rankings, Dust pot payouts, and milestone crates (<strong>5-Streak = +1 Crate, 10-Streak = +1 Mahogany Crate</strong>).</li>
          <li><strong>Unlimited Free Play</strong>: Keep playing as many rounds as you like after your 3 ranked runs, track your free-play high score, and export comparison posters anytime.</li>
        </ul>
      </div>
    `;
  }

  if (tabId === "tour") {
    return zh ? `
      <div class="rm-section">
        <h4>1. 核心公式：馆藏估价（Appraisal）× 策展热度（Hype）</h4>
        <ul>
          <li>在 2×4 单屏 8 张真实文物手牌中挑选 <strong>1–5 张</strong>组成策展牌型，单站累计得分达到目标即晋级，连过 <strong>6 站</strong>即为巡展通关（并解锁无尽模式）。</li>
          <li>选中 1–4 张牌时，能与已选牌形成同分馆、跨纪元顺子或巨微极差的关联手牌会自动亮起<strong>柔和暗金共振边</strong>，助你一眼看穿组合可能。</li>
        </ul>
      </div>
      <div class="rm-section">
        <h4>2. 核心大牌型速查</h4>
        <table class="rm-table">
          <thead><tr><th>牌型名称</th><th>构成条件</th><th>策略定位</th></tr></thead>
          <tbody>
            <tr><td><strong>镇馆同花顺</strong></td><td>5 张同分馆且横跨 ≥4 个历史纪元</td><td>最高倍率终极牌型</td></tr>
            <tr><td><strong>极差葫芦</strong></td><td>3 巨物(≥60cm) + 2 微雕(≤20cm) 或反向</td><td>大卫与歌利亚反差流</td></tr>
            <tr><td><strong>同馆同花</strong></td><td>5 张全部来自同一座大都会分馆</td><td>吃满 18 分馆永久光环</td></tr>
            <tr><td><strong>千年顺子</strong></td><td>5 张横跨上古/帝国/中世/古典/近代 5 纪元</td><td>时间轴流派核心</td></tr>
          </tbody>
        </table>
      </div>
      <div class="rm-section">
        <h4>3. 策展圣物架 &amp; 每日特展（Daily Seed）</h4>
        <ul>
          <li>每过 1 站进入轮间商店，用局内金币购买最多 <strong>5 枚策展圣物（Curator's Relics）</strong> 与牌型升级典籍，从左到右连锁引爆热度倍率。</li>
          <li><strong>每日特展（Daily Seed）</strong>：每天 UTC+8 00:00 刷新，全服玩家使用完全相同的 32 件馆藏与商店序列，0 卡直接开打，纯拼策展构筑技术。</li>
        </ul>
      </div>
    ` : `
      <div class="rm-section">
        <h4>1. Core Formula: Appraisal × Hype</h4>
        <ul>
          <li>From your single-screen 8-card gallery hand, exhibit <strong>1–5 artifacts</strong> to hit the Tour target score. Clear <strong>6 Tours</strong> to complete a run and unlock Endless Mode.</li>
          <li>Selecting 1–4 cards softly highlights resonant cards in your hand (same Wing, missing Era, or Giant/Mini contrast) without taking decisions away from you.</li>
        </ul>
      </div>
      <div class="rm-section">
        <h4>2. Signature Museum Hand Recipes</h4>
        <table class="rm-table">
          <thead><tr><th>Hand Recipe</th><th>Requirement</th><th>Identity</th></tr></thead>
          <tbody>
            <tr><td><strong>Civilization Royal</strong></td><td>5 cards from 1 Wing spanning ≥4 Eras</td><td>Ultimate endgame multiplier</td></tr>
            <tr><td><strong>David &amp; Goliath House</strong></td><td>3 Giants (≥60cm) + 2 Minis (≤20cm), or vice versa</td><td>Extreme scale contrast build</td></tr>
            <tr><td><strong>Wing Flush</strong></td><td>All 5 cards from the same Met Wing</td><td>Maximizes Wing Prestige Auras</td></tr>
            <tr><td><strong>Millennia Run</strong></td><td>5 cards spanning all 5 historical Eras</td><td>5,000-year timeline build</td></tr>
          </tbody>
        </table>
      </div>
      <div class="rm-section">
        <h4>3. Curator's Relics &amp; Daily Exhibit (Fixed Seed)</h4>
        <ul>
          <li>Between Tours, spend run gold in the Curator Shop on up to <strong>5 Curator's Relics</strong> and Exhibition Guides that trigger left-to-right every hand.</li>
          <li><strong>Daily Exhibit</strong>: Refreshes daily at 00:00 UTC+8. Every player worldwide gets the exact same 32-artifact deck and shop order — zero cards required.</li>
        </ul>
      </div>
    `;
  }

  if (tabId === "exhibits") {
    return zh ? `
      <div class="rm-section">
        <h4>1. 100% 反 Pay-to-Win 独立游戏承诺</h4>
        <ul>
          <li>本作不卖任何战力数值卡包。所有文物补给箱均可通过免费日常补给、午夜鉴宝连胜里程碑、世界巡展通关与主题策展册免费获取。</li>
          <li><strong>黑标 10.0 评级硬壳 &amp; 乾隆式藏家朱印</strong>为纯收藏荣誉外观，并带全服唯一钢印序号。</li>
        </ul>
      </div>
      <div class="rm-section">
        <h4>2. 精选主题策展册 &amp; 18 座分馆永久光环</h4>
        <ul>
          <li>在「策展册」中集齐任意一组主题展品即可盖下火漆章领取补给箱；差最后 1 张（4/5）时支持使用借调令或金粉 100% 明牌补缺。</li>
          <li>点亮 <strong>18 座真实大都会分馆</strong>声望等级后，对应分馆文物在「世界巡展」中将获得永久<strong>馆藏估价光环加成</strong>。</li>
        </ul>
      </div>
    ` : `
      <div class="rm-section">
        <h4>1. 0% Pay-to-Win Guarantee</h4>
        <ul>
          <li>Zero paid power advantages. Every artifact crate is earned through daily free restocks, Midnight Appraisal streak milestones, World Tour clears, and Curated Exhibits.</li>
          <li><strong>Black Label 10.0 Slabs &amp; Collector Seals</strong> celebrate your favorite pieces with unique global serial numbers.</li>
        </ul>
      </div>
      <div class="rm-section">
        <h4>2. Curated Exhibits &amp; 18 Museum Wing Auras</h4>
        <ul>
          <li>Seal curated thematic Exhibits for bonus crates. At 4/5 pieces, use a Loan Permit or Curator Dust for a 100% deterministic final pick (zero randomness).</li>
          <li>Leveling up any of the <strong>18 Met Museum Wings</strong> grants a permanent <strong>Appraisal Aura</strong> to that wing's artifacts inside World Tour Runs.</li>
        </ul>
      </div>
    `;
  }

  return zh ? `
    <div class="rm-section">
      <h4>1. 馆际溯源换卡与单卡围观</h4>
      <ul>
        <li>在任意文物档案中可一键复制 <code>/c/编号</code> 单卡分享短链，好友点开即可欣赏高清真文物并免登录体验 10 秒鉴宝。</li>
        <li>在「策展册 → 馆际换卡」中可用多余副本生成 <code>/t/</code> 同稀有度 1 换 1 交换函或 <code>/g/</code> 赠礼盒，成交后文物将永久保留赠送人的<strong>馆际溯源签</strong>。</li>
      </ul>
    </div>
    <div class="rm-section">
      <h4>2. 免登录跨设备云存档（12 位恢复码）</h4>
      <ul>
        <li>无需注册账号，系统自动为当前浏览器分配匿名策展人存档。</li>
        <li>点击右上角「菜单 → 云端恢复码与存档」即可复制 <strong>12 位恢复码</strong>，在新手机或新浏览器直接输入即可 100% 无损恢复全部馆藏与纪录。</li>
      </ul>
    </div>
  ` : `
    <div class="rm-section">
      <h4>1. Provenance Swaps &amp; Single-Card Sharing</h4>
      <ul>
        <li>From any Artifact Dossier, copy its <code>/c/ID</code> link so friends can inspect the piece and jump into 10s Midnight Appraisal with zero login.</li>
        <li>In <strong>Exhibits → Provenance Trade</strong>, create fair 1-for-1 <code>/t/</code> swaps or <code>/g/</code> gift crates. Swapped pieces carry a permanent <strong>Provenance Tag</strong> from the sender.</li>
      </ul>
    </div>
    <div class="rm-section">
      <h4>2. Zero-Login Cross-Device Save (12-Char Recovery Code)</h4>
      <ul>
        <li>Your museum vault saves automatically with no signup required.</li>
        <li>Open <strong>Menu → Save &amp; recovery code</strong> to copy your 12-character code and restore your entire collection on any other browser or phone.</li>
      </ul>
    </div>
  `;
}

export function openDetailedRulesModal(ctx, initialTab = "") {
  const zh = ctx.lang === "zh";
  const isIndie = ctx.profile?.features?.is_indie_v1 !== false;
  const tabs = isIndie ? INDIE_TABS : FULL_TABS;
  let active = tabs.some((t) => t.id === initialTab) ? initialTab : tabs[0].id;

  const paint = (box) => {
    box.classList.add("modal-wide");
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <h3 style="margin:0;color:var(--gold);font-family:var(--font-serif);font-size:24px">${zh ? "奇珍对撞 · 策展人玩法手册" : "Curio Clash · Curator's Handbook"}</h3>
        <span class="badge tier-UR">${zh ? "0% 氪金 · 24,081 件真实馆藏" : "0% Pay-to-Win · 24,081 Real Artifacts"}</span>
      </div>
      <div class="rm-tabs">
        ${tabs.map((tb) => `<button class="chip-btn ${active === tb.id ? "active" : ""}" data-rm-tab="${tb.id}">${zh ? tb.zh : tb.en}</button>`).join("")}
      </div>
      <div class="rm-body">${renderIndieBody(active === "card" || active === "combat" ? "tour" : active, zh)}</div>
      <div style="text-align:right;margin-top:14px">
        <button class="btn" id="rmCloseBtn">${zh ? "明白了，开始夜班" : "Got It — Enter Gallery"}</button>
      </div>`;
    box.querySelectorAll("[data-rm-tab]").forEach((btn) => {
      btn.onclick = () => {
        active = btn.dataset.rmTab;
        paint(box);
      };
    });
    box.querySelector("#rmCloseBtn").onclick = () => ctx.closeModal();
  };

  ctx.openModal("", paint);
}
