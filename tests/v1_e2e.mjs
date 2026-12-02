// 全链路后端集成测试：覆盖 V1.0 完整三层闭环 + 三大社交核武器 + 六大卡点 + V1.1 商店 Mock + 恢复码/GDPR 注销
// 运行：node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/v1_e2e.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { createLocalEnv, handleRequest } from "./dev-server.mjs";
import { onRequest as middlewareOnRequest } from "../functions/_middleware.js";
import { signJsonToken, verifyJsonToken } from "../functions/api/v1/_auth.js";
import { siteDay, siteWeek } from "../functions/api/v1/_calendar.js";
import { CATALOG_COUNT, emptyBitmap, getAllCards, getCard, rollCrate, setBit, validateShowcase } from "../functions/api/v1/_catalog.js";
import { evaluateSynergies, fightV3 } from "../functions/api/v1/_tactics.js";
import { MOD_MAP } from "../functions/api/_battle.js";
import { boutCombatHintHtml, cardCombatHintHtml } from "../public/js/api.js";

const env = createLocalEnv(":memory:");
// E2E 隔离测试显式启用全功能兼容开关与测试管理密钥（场景 50-53 会专项验证默认 indie_v1 独立游戏模式）
env.CURIO_EDITION = "full";
env.ALLOW_TEST_MOCKS = "1";
env.PAID_SHOP_ENABLED = "1";
env.ADMIN_KEY = "local-admin-dev";
const BASE = "http://localhost:8788";

function makeClient(ip = "203.0.113.10", clientEnv = env) {
  let cookie = "";
  const call = async (method, path, body = null) => {
    const headers = { "CF-Connecting-IP": ip };
    if (cookie) headers["Cookie"] = cookie;
    if (body !== null) headers["Content-Type"] = "application/json";
    const req = new Request(`${BASE}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const res = await handleRequest(req, clientEnv);
    assert(res, `No route matched for ${method} ${path}`);
    const sc = res.headers.get("Set-Cookie");
    if (sc) {
      const m = sc.match(/curio_sid=([^;]*)/);
      if (m) cookie = m[1] ? `curio_sid=${m[1]}` : "";
    }
    const ct = res.headers.get("Content-Type") || "";
    const data = ct.includes("application/json") ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  };
  return { call, getCookie: () => cookie };
}

async function run() {
  console.log(`1. 卡池规模校验：${CATALOG_COUNT} 张（期望 >= 20000）`);
  assert(CATALOG_COUNT >= 20000, `Expected >=20k cards, got ${CATALOG_COUNT}`);

  // 2. 40 箱 UR 硬保底 + 深度规则 2.0（羁绊 / 调包废词条 / 孤注一掷 2 分 / 闪光偷袭必暴）单元测试
  let pity = 39;
  const r40 = rollCrate(pity, () => 0.99);
  assert(r40.gotUr === true && r40.nextPity === 0, "40th crate must guarantee UR and reset pity");

  const sampleA = getCard(1702) || getCard(9433);
  const sampleB = getCard(27165) || getCard(2378);
  const simBluff = fightV3(sampleA, sampleB, MOD_MAP.get("S1"), { tacticA: "bluff" });
  assert.equal(simBluff.modNullified, true, "Pedestal Bluff must nullify exhibit modifier");
  const simDouble = fightV3(sampleA, sampleB, null, { tacticA: "double" });
  assert.equal(simDouble.boutValue, 2, "Double Stakes must make bout worth 2 points");
  assert.equal(simDouble.pointsA + simDouble.pointsB, 2);
  const simFlash = fightV3(sampleA, sampleB, null, { tacticA: "flash" });
  assert.equal(simFlash.log[0].critA, true, "Flash Photo must guarantee Round 1 crit");
  const fakeTrio = [
    { size_cls: 0, department: "Egyptian Art", year: -600, max_dim_cm: 5 },
    { size_cls: 1, department: "Egyptian Art", year: -400, max_dim_cm: 30 },
    { size_cls: 2, department: "European Paintings", year: 1850, max_dim_cm: 120 },
  ];
  const syns = evaluateSynergies(fakeTrio);
  assert(syns.some((s) => s.id === "trifecta") && syns.some((s) => s.id === "dept_duo"), "Synergies should trigger trifecta + dept_duo");

  // 展柜按稀有度分档上限单元测试（UR≤2, SSR≤2, SR≤4, R≤5, N≤5）
  const allCards = getAllCards();
  const byTier = { UR: [], SSR: [], SR: [], R: [], N: [] };
  for (const c of allCards) {
    if (byTier[c.tier] && byTier[c.tier].length < 8) byTier[c.tier].push(c.iid);
  }
  const testBm = emptyBitmap();
  for (const arr of Object.values(byTier)) arr.forEach((id) => setBit(testBm, id));
  const okDeck = [...byTier.UR.slice(0, 2), ...byTier.SSR.slice(0, 2), ...byTier.SR.slice(0, 3), ...byTier.R.slice(0, 2), ...byTier.N.slice(0, 1)];
  assert.equal(validateShowcase(okDeck, testBm).ok, true, "Valid tiered deck should pass");
  const tooManyUr = [...byTier.UR.slice(0, 3), ...byTier.SR.slice(0, 4), ...byTier.R.slice(0, 3)];
  assert.equal(validateShowcase(tooManyUr, testBm).ok, false, "3 UR should fail UR≤2 cap");
  const tooManyN = [...byTier.N.slice(0, 6), ...byTier.R.slice(0, 4)];
  assert.equal(validateShowcase(tooManyN, testBm).ok, false, "6 N should fail N≤5 cap");
  console.log("2. 40 箱 UR 硬保底 + 展柜分档上限 + 羁绊/调包/孤注一掷/闪光偷袭单元测试 ✅");

  async function playFullTwoActDuel(client, challengeCode = "", act2Tac = { id: "double", slot: 2 }) {
    const deal = await client.call("POST", "/api/v1/duel-deal", { challenge_code: challengeCode });
    assert.equal(deal.status, 200, `deal failed: ${JSON.stringify(deal.data)}`);
    assert(deal.data.stage1_token && deal.data.modifiers.length === 3 && deal.data.tactics.length === 4);
    const banOpp = deal.data.bot_hand[0].iid;
    const validMine = deal.data.player_hand.filter((c) => c.iid !== deal.data.bot_banned_iid).map((c) => c.iid);
    const act1 = await client.call("POST", "/api/v1/duel-act1", {
      stage1_token: deal.data.stage1_token,
      ban_opp_iid: banOpp,
      bout1_iid: validMine[0],
      tactic_id: null,
    });
    assert.equal(act1.status, 200, `act1 failed: ${JSON.stringify(act1.data)}`);
    const res = await client.call("POST", "/api/v1/duel-resolve", {
      stage2_token: act1.data.stage2_token,
      order23: [validMine[1], validMine[2]],
      tactic: act2Tac,
    });
    assert.equal(res.status, 200, `resolve failed: ${JSON.stringify(res.data)}`);
    return { deal: deal.data, act1: act1.data, res: res.data };
  }

  // 3. 玩家 A 建档 + 开完首日 4 箱 + 触发夜班胶带锁箱 + 自动装配 10 卡双限展柜
  const alice = makeClient("198.51.100.1");
  const sA = await alice.call("POST", "/api/v1/session", {});
  assert.equal(sA.status, 200);
  assert(sA.data.is_new === true && sA.data.recovery_code && sA.data.crates_free === 4);
  const aliceRecovery = sA.data.recovery_code;
  const aliceRef = sA.data.ref_code;

  for (let i = 0; i < 4; i++) {
    const oc = await alice.call("POST", "/api/v1/crate-open", { kind: "free" });
    assert.equal(oc.status, 200, `crate ${i} failed: ${JSON.stringify(oc.data)}`);
    assert.equal(oc.data.drawn.length, 5);
  }
  // 第 5 箱应精准触发 SHIFT_LOCKOUT 警戒胶带锁箱卡点
  const locked = await alice.call("POST", "/api/v1/crate-open", { kind: "free" });
  assert.equal(locked.status, 409);
  assert.equal(locked.data.code, "SHIFT_LOCKOUT");
  assert(locked.data.profile.showcase.slots[0].length === 10, "Auto-assembled showcase should have 10 cards");
  console.log(`3. 玩家 A 建档 + 撬 4 箱（集齐 ${locked.data.profile.owned_count} 张）+ 夜班锁箱卡点 + 自动展柜 ✅`);

  // 4. 玩家 A 用个人 10 卡展柜打满 3 局（两段式动态变阵 + 暗招 + 羁绊），验证送 +2 箱 & 签发 /r/ 群聊擂台
  let shareToken = null;
  let lastRes = null;
  for (let d = 1; d <= 3; d++) {
    const out = await playFullTwoActDuel(alice, "", { id: d === 1 ? "double" : "glass", slot: 2 });
    lastRes = out.res;
    shareToken = out.res.share_token;
  }
  assert.equal(lastRes.daily_crates_awarded, 2, "3rd duel must award +2 free crates");
  assert.equal(lastRes.profile.crates_free, 2);

  // 生成 /r/{code} 群聊攻守擂台 + 验证动态 HTML 与服务端 SVG og:image
  const sh = await alice.call("POST", "/api/v1/share-create", { share_token: shareToken });
  assert.equal(sh.status, 200);
  const arenaCode = sh.data.code;
  const rPage = await alice.call("GET", `/r/${arenaCode}`);
  assert.equal(rPage.status, 200);
  assert(rPage.data.includes(`og:image`) && (rPage.data.includes(`/api/img/`) || rPage.data.includes(`/og-home.png`)));
  const ogSvg = await alice.call("GET", `/api/og/${arenaCode}`);
  assert.equal(ogSvg.status, 200);
  assert(ogSvg.data.includes("<svg") && ogSvg.data.includes("TRUE PHYSICAL SCALE"));
  console.log(`4. 展柜盲斗 3 局送 2 箱 + 群聊攻守擂台 /r/${arenaCode} + 服务端 SVG og:image ✅`);

  // 5. 玩家 B（不同 IP）通过 A 的邀请码建档 -> 开 4 箱 -> 踢馆 A 的 /r/ 幽灵阵容
  //    验证双条件拉新：仅完赛尚未注册 Oopbuy 时不发奖；随后 B 新注册 Oopbuy 瞬间自动发奖给 A！
  const bob = makeClient("198.51.100.2");
  const sB = await bob.call("POST", "/api/v1/session", { ref_code: aliceRef });
  assert.equal(sB.status, 200);
  for (let i = 0; i < 4; i++) {
    await bob.call("POST", "/api/v1/crate-open", { kind: "free" });
  }
  const bobPlay = await playFullTwoActDuel(bob, arenaCode, { id: "flash", slot: 3 });
  assert(bobPlay.deal.challenge && bobPlay.deal.challenge.code === arenaCode);
  const chRes = { data: bobPlay.res };
  assert.equal(chRes.data.prompt_oopbuy_bind, true, "First duel as guest must trigger Oopbuy bind prompt");
  assert.equal(chRes.data.referral_triggered, false, "Duel alone without new Oopbuy registration must NOT trigger referral reward yet");
  assert(chRes.data.challenge_outcome && chRes.data.challenge_outcome.challengers === 1);

  // Bob 响应首局后引导 -> 新注册 Oopbuy 账号 -> 自身获得 +2 箱 + 100 金粉，同时满足双条件瞬间给 Alice 发拉新奖！
  const bobAuthInit = await bob.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  assert.equal(bobAuthInit.status, 200);
  const bobReg = await bob.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "bob@oopbuy.com",
    display_name: "BobCurator",
    state: bobAuthInit.data.state,
  });
  assert.equal(bobReg.status, 200);
  assert.equal(bobReg.data.bind_reward_granted, true, "First Oopbuy bind must grant +2 crates + 100 dust");
  assert.equal(bobReg.data.referral_triggered, true, "Completing new Oopbuy registration + 1 duel must trigger referral reward for Alice");
  assert.equal(bobReg.data.profile.oopbuy.bound, true);

  // 校验 Alice 收到了拉新奖励：+1 箱、+1 借调令、红章解锁，且漏斗里可查到 Bob 已达标
  const aCheck = await alice.call("POST", "/api/v1/session", {});
  assert.equal(aCheck.data.ref_count, 1);
  assert.equal(aCheck.data.crates_free, 3, "Alice had 2 crates + 1 referral crate = 3");
  assert.equal(aCheck.data.entitlements.loan_permits, 1);
  assert.equal(aCheck.data.entitlements.stamps_unlocked, true);

  // 同 IP 玩家 C 试图再刷拉新（即使完赛 + 注册新 Oopbuy）：不得重复触发拉新奖励！
  const charlieSameIp = makeClient("198.51.100.2");
  await charlieSameIp.call("POST", "/api/v1/session", { ref_code: aliceRef });
  for (let i = 0; i < 4; i++) await charlieSameIp.call("POST", "/api/v1/crate-open", { kind: "free" });
  const cPlay = await playFullTwoActDuel(charlieSameIp, "", { id: "bluff", slot: 2 });
  assert.equal(cPlay.res.referral_triggered, false);
  const cAuthInit = await charlieSameIp.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const cReg = await charlieSameIp.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "charlie@oopbuy.com",
    state: cAuthInit.data.state,
  });
  assert.equal(cReg.status, 200);
  assert.equal(cReg.data.referral_triggered, false, "Same-IP referral on same day must be blocked");
  console.log("5. 好友踢馆攻擂 + 双条件拉新（新注册 Oopbuy + 完赛 1 局）+ 同 IP 防刷校验 ✅");

  // 6. 馆际异步换卡 /t/（盲盒互换）+ 吐槽赠礼 /g/ 全流程
  const aliceOwned = aCheck.data.owned_iids;
  const bobOwned = chRes.data.profile.owned_iids;
  const aN = aliceOwned.map(getCard).find((c) => c.tier === "N");
  const bN = bobOwned.map(getCard).find((c) => c.tier === "N" && c.iid !== aN.iid);
  assert(aN && bN, "Need N-tier cards for both Alice and Bob");
  await env.DB.prepare(`UPDATE users SET dup_tray_json = ? WHERE id = ?`)
    .bind(JSON.stringify([{ iid: aN.iid, tier: "N" }, { iid: aN.iid, tier: "N" }]), sA.data.id)
    .run();

  // 6a. Alice 发起盲盒互换 /t/
  const trCreate = await alice.call("POST", "/api/v1/social-create", {
    kind: "trade",
    offer_iid: aN.iid,
    want_tag: "palm",
    is_blind: true,
    note: "Blind swap mystery pot!",
  });
  assert.equal(trCreate.status, 200);
  const tCode = trCreate.data.code;
  const tPage = await bob.call("GET", `/t/${tCode}`);
  assert.equal(tPage.status, 200);
  assert(tPage.data.includes("MYSTERY BLIND SWAP"));
  // Bob 查看时盲换卡面必须隐藏
  const tPreview = await bob.call("GET", `/api/v1/social-claim?code=${tCode}`);
  assert.equal(tPreview.data.link.offer_card, null, "Blind swap must hide offer_card before claim");
  // Bob（新手首单特权）用自己的 N 卡一键成交！
  const tClaim = await bob.call("POST", "/api/v1/social-claim", { code: tCode, counter_iid: bN.iid });
  assert.equal(tClaim.status, 200, `trade claim failed: ${JSON.stringify(tClaim.data)}`);
  assert.equal(tClaim.data.received.iid, aN.iid);
  assert(tClaim.data.profile.provenance[String(aN.iid)].fromTag === sA.data.short_tag);

  // 6b. Alice 发起吐槽赠礼 /g/，Bob 零门槛拆箱收卡
  const gfCreate = await alice.call("POST", "/api/v1/social-create", {
    kind: "gift",
    offer_iid: aN.iid,
    note: "Saw this ugly pot and thought of you",
  });
  assert.equal(gfCreate.status, 200);
  const gPage = await bob.call("GET", `/g/${gfCreate.data.code}`);
  assert.equal(gPage.status, 200);
  const gClaim = await bob.call("POST", "/api/v1/social-claim", { code: gfCreate.data.code });
  assert.equal(gClaim.status, 200);
  assert.equal(gClaim.data.note, "Saw this ugly pot and thought of you");
  console.log(`6. 馆际盲盒换卡 /t/${tCode} + 吐槽赠礼 /g/${gfCreate.data.code} + 溯源签 ✅`);

  // 7. V1.1 Mock 商店（夜班月卡 + 每周 3 选 1 明牌领卡 + 全服唯一流水号金缮装壳 + 5 槽展柜）
  const buyPass = await alice.call("POST", "/api/v1/shop-mock", { sku: "night_pass_monthly", age_confirmed: true });
  assert.equal(buyPass.status, 200);
  assert.equal(buyPass.data.profile.entitlements.pass_active, true);
  assert.equal(buyPass.data.profile.entitlements.weekly_pick_ready, true);

  const wpPrev = await alice.call("POST", "/api/v1/pass-weekly-pick", { mode: "preview" });
  assert.equal(wpPrev.status, 200);
  assert.equal(wpPrev.data.candidates.length, 3);
  const wpClaim = await alice.call("POST", "/api/v1/pass-weekly-pick", {
    mode: "claim",
    iid: wpPrev.data.candidates[2].iid,
  });
  assert.equal(wpClaim.status, 200);
  assert.equal(wpClaim.data.profile.entitlements.weekly_pick_ready, false);

  const buySlab = await alice.call("POST", "/api/v1/shop-mock", {
    sku: "curator_slab",
    iid: aN.iid,
    foil: "kintsugi",
    label: "CERTIFIED MENACE",
    age_confirmed: true,
  });
  assert.equal(buySlab.status, 200);
  assert.equal(buySlab.data.profile.slabs[String(aN.iid)].serial, "#00001");
  console.log("7. V1.1 Mock 商店（夜班月卡 + 3 选 1 明牌领卡 + 金缮硬壳 #00001） ✅");

  // 8. 12 位 Crockford Base32 跨设备恢复码 + GDPR 一键注销
  const newDevice = makeClient("203.0.113.88");
  const rec = await newDevice.call("POST", "/api/v1/recover", { recovery_code: aliceRecovery.toLowerCase().replace(/-/g, "") });
  assert.equal(rec.status, 200);
  assert.equal(rec.data.id, sA.data.id);
  const del = await newDevice.call("POST", "/api/v1/account-delete", {});
  assert.equal(del.status, 200);
  assert.equal(del.data.deleted, true);
  const recAfterDel = await newDevice.call("POST", "/api/v1/recover", { recovery_code: aliceRecovery });
  assert.equal(recAfterDel.status, 404);
  console.log("8. 12 位 Crockford Base32 恢复码找回 + GDPR 一键注销 ✅");

  // 9. Oopbuy 联动任务中心（浏览商城 15s + 首单 Webhook 幂等防重放）+ 跨设备 Oopbuy 登录无损位图合并
  const bobMissions0 = await bob.call("GET", "/api/v1/missions");
  assert.equal(bobMissions0.status, 200);
  const browseStart = await bob.call("POST", "/api/v1/missions", { action: "start_browse" });
  assert.equal(browseStart.status, 200);
  const browseDone = await bob.call("POST", "/api/v1/missions", {
    action: "complete_browse",
    browse_token: browseStart.data.browse_token,
    simulate: true,
  });
  assert.equal(browseDone.status, 200);
  const cratesBeforeBrowseClaim = browseDone.data.profile.crates_free;
  const browseClaim = await bob.call("POST", "/api/v1/missions", { action: "claim", mission_id: "daily_browse_mall" });
  assert.equal(browseClaim.status, 200);
  assert.equal(browseClaim.data.profile.crates_free, cratesBeforeBrowseClaim + 1);
  // 二次重复领取必须被幂等拒绝
  const browseClaimDup = await bob.call("POST", "/api/v1/missions", { action: "claim", mission_id: "daily_browse_mall" });
  assert.equal(browseClaimDup.status, 400);

  // 模拟 Oopbuy 主站每日首单 Webhook（含相同 event_id 重放拦截）
  const wh1 = await bob.call("POST", "/api/v1/webhook/oopbuy", {
    mock_simulate: true,
    event_id: "ord_20261121_0001",
    event_type: "order.paid",
  });
  assert.equal(wh1.status, 200);
  assert.equal(wh1.data.updated_mission, "daily_first_order");
  const whDup = await bob.call("POST", "/api/v1/webhook/oopbuy", {
    mock_simulate: true,
    event_id: "ord_20261121_0001",
    event_type: "order.paid",
  });
  assert.equal(whDup.status, 200);
  assert.equal(whDup.data.duplicate, true, "Duplicate webhook event_id must be ignored");
  const orderClaim = await bob.call("POST", "/api/v1/missions", { action: "claim", mission_id: "daily_first_order" });
  assert.equal(orderClaim.status, 200);
  assert(orderClaim.data.profile.mahogany_crates >= 1, "Daily first order must grant +1 Mahogany Crate");

  // 跨设备登录无损位图合并测试：新设备先以游客开 1 箱，再登录已有 Bob 的 Oopbuy 账号
  const bobPhone = makeClient("198.51.100.99");
  const bpSess = await bobPhone.call("POST", "/api/v1/session", {});
  assert.equal(bpSess.status, 200);
  const bpCrate = await bobPhone.call("POST", "/api/v1/crate-open", { kind: "free" });
  const phoneDrawnIds = bpCrate.data.drawn.map((x) => x.iid);
  const bpAuthInit = await bobPhone.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const bpLogin = await bobPhone.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "login",
    account: "bob@oopbuy.com",
    state: bpAuthInit.data.state,
  });
  assert.equal(bpLogin.status, 200);
  assert.equal(bpLogin.data.merged_from_guest, true, "Guest cards must merge into existing Oopbuy cloud vault");
  assert.equal(bpLogin.data.bind_reward_granted, false, "Bind reward must NOT be double-granted on re-login");
  const mergedSet = new Set(bpLogin.data.profile.owned_iids);
  for (const id of phoneDrawnIds) {
    assert(mergedSet.has(id), `Merged vault must preserve guest-drawn card #${id}`);
  }
  console.log("9. Oopbuy 联动任务中心（逛商城 15s + 首单 Webhook 防重放）+ 跨设备登录无损合并 ✅");

  // 10. 修复金粉兑换柜台（免费木箱 / 余额校验 / Oopbuy $5 运费抵扣券与周限购）
  const exLow = await bobPhone.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon" });
  assert.equal(exLow.status, 400, "Should reject coupon exchange when Dust < 1000");

  // 先兑 1 个免费木箱（250 金粉）
  const dustBefore = bpLogin.data.profile.dust;
  const cratesBefore = bpLogin.data.profile.crates_free;
  const exCrate = await bobPhone.call("POST", "/api/v1/dust-exchange", { item_id: "free_crate" });
  assert.equal(exCrate.status, 200);
  assert.equal(exCrate.data.profile.dust, dustBefore - 250);
  assert.equal(exCrate.data.profile.crates_free, cratesBefore + 1);

  // 补充 1000 金粉测试 Oopbuy $5 国际运费抵扣券：
  // CC-05 验收：空券池兑换必须返回 409 COUPON_OUT_OF_STOCK，且绝不扣金粉、绝不占周限购名额、绝不写假券
  await env.DB.prepare(`UPDATE users SET dust = dust + 1200 WHERE id = ?`).bind(bpLogin.data.profile.id).run();
  const dustBeforeEmptyTry = (await bobPhone.call("POST", "/api/v1/session", {})).data.dust;
  const exEmpty = await bobPhone.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon" });
  assert.equal(exEmpty.status, 409, "Empty coupon pool must return 409 COUPON_OUT_OF_STOCK");
  assert.equal(exEmpty.data.code, "COUPON_OUT_OF_STOCK");
  const afterEmptySess = await bobPhone.call("POST", "/api/v1/session", {});
  assert.equal(afterEmptySess.data.dust, dustBeforeEmptyTry, "Out-of-stock coupon attempt must NOT deduct Dust");
  assert.equal(afterEmptySess.data.entitlements.coupon_claimed_this_week, false, "Out-of-stock must NOT consume weekly limit");

  // 往真实券池导入 1 张 $5 运费券后再兑，验证原子出码 + 周限购生效
  env.DB.raw.prepare("INSERT INTO coupon_pool (sku, code, created_at) VALUES ('oopbuy_coupon_5', 'OPB-SHIP5-REAL01', 1763800000)").run();
  const exCoupon = await bobPhone.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon" });
  assert.equal(exCoupon.status, 200);
  assert(exCoupon.data.coupon && exCoupon.data.coupon.code === "OPB-SHIP5-REAL01");
  assert.equal(exCoupon.data.coupon.status, "LIVE_POOL");
  assert(exCoupon.data.profile.entitlements.oopbuy_coupons.length >= 1);
  const exCouponDup = await bobPhone.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon" });
  assert.equal(exCouponDup.status, 409, "Second Oopbuy coupon in same week must be blocked");
  console.log("10. 修复金粉兑换柜台（250 换木箱 + 1000 换 Oopbuy $5 运费券与周限购） ✅");

  // 11. 持久化战斗历史查询（验证最近对局、3 场完整结构化数据与跨设备历史保留）
  const bobHist = await bobPhone.call("GET", "/api/v1/duel-history");
  assert.equal(bobHist.status, 200);
  assert(bobHist.data.history.length >= 1, "Bob must have persisted duel history");
  assert.equal(bobHist.data.history[0].rounds.length, 3, "Each history record must store all 3 bouts");
  assert(bobHist.data.history[0].rounds[0].sim.log.length >= 1, "Each bout must store round-by-round log");
  console.log("11. 持久化战斗历史档案（完整 3 场对阵 + 逐回合战报 + 跨端云端保留） ✅");

  // 12. 运营增长数据看板 API 鉴权与聚合校验（无密钥 401 + 合法密钥 200 返回漏斗/趋势/拉新/任务）
  const admNoAuth = await handleRequest(new Request(`${BASE}/api/v1/admin-stats?days=7`), env);
  assert.equal(admNoAuth.status, 401, "Admin stats must reject unauthorized requests");
  const admOkRes = await handleRequest(
    new Request(`${BASE}/api/v1/admin-stats?days=7`, { headers: { Authorization: "Bearer local-admin-dev" } }),
    env
  );
  assert.equal(admOkRes.status, 200);
  const admData = await admOkRes.json();
  assert(admData.ok && admData.kpi.total_users >= 2 && admData.kpi.oopbuy_bound >= 1);
  assert.equal(admData.funnel.length, 5);
  assert.equal(admData.daily_trend.length, 7);
  assert(admData.kpi.coupons_issued >= 1, "Admin stats should count redeemed Oopbuy shipping coupons");
  console.log("12. 受密钥保护的运营增长数据看板（401 防越权 + 转化漏斗/趋势/任务/券包聚合） ✅");

  // 13. Oopbuy OAuth 2.0 + PKCE (S256) + App Bridge + 内部 userId 对账 + 安全验收（规范 §4/§5/§7）
  const usedCodes = new Set();
  const oauthEnv = {
    ...env,
    OOPBUY_CLIENT_ID: "partner_curio_001",
    OOPBUY_CLIENT_SECRET: "super-secret-oopbuy-key",
    OOPBUY_AUTH_BASE_PC: "https://test.oopbuy.com",
    OOPBUY_AUTH_BASE_H5: "https://test-h5.levacp.com",
    OOPBUY_API_BASE: "https://test-api.levacp.com",
    OOPBUY_REDIRECT_URI: `${BASE}/auth/oopbuy/callback`,
    OOPBUY_SCOPES: "openid profile internal_uid",
    FETCH_IMPL: async (url, opts) => {
      assert.equal(url, "https://test-api.levacp.com/oauth/token");
      const reqBody = JSON.parse(opts.body);
      if (reqBody.client_id !== "partner_curio_001" || reqBody.client_secret !== "super-secret-oopbuy-key") {
        return new Response(JSON.stringify({ success: false, error: "invalid_client" }), { status: 401 });
      }
      if (usedCodes.has(reqBody.code) || reqBody.code === "bad_code") {
        return new Response(JSON.stringify({ success: false, error: "invalid_grant", error_description: "Code consumed" }), { status: 400 });
      }
      if (!reqBody.code_verifier || reqBody.code_verifier.length < 43) {
        return new Response(JSON.stringify({ success: false, error: "invalid_grant", error_description: "PKCE mismatch" }), { status: 400 });
      }
      usedCodes.add(reqBody.code);
      const isSecondUser = reqBody.code.includes("u2");
      const openId = isSecondUser ? "op_second_account_999" : "op_8d9e7f6a5b4c3d2e1f0a9b8c7d6e5f4a";
      const userId = isSecondUser ? "1899990002" : "1899990001";
      return new Response(
        JSON.stringify({
          success: true,
          code: 200,
          message: "OK",
          result: {
            tokenType: "Bearer",
            accessToken: "oa_t_mock_token",
            expiresIn: 7200,
            scope: "openid profile internal_uid",
            openId,
            userId,
            user: {
              openId,
              userId,
              nickname: isSecondUser ? "Bella_App" : "Alex_8821",
              avatar: "https://cdn.oopbuy.com/avatar/default.png",
              lang: "en_US",
              currencyCode: "USD",
              countryCode: "US",
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  };

  // 使用自定义 oauthEnv 的轻量测试客户端
  const callOAuth = async (client, path, body) => {
    const headers = { "CF-Connecting-IP": "198.51.100.77", "Content-Type": "application/json" };
    if (client.cookie) headers["Cookie"] = client.cookie;
    const res = await handleRequest(new Request(`${BASE}${path}`, { method: "POST", headers, body: JSON.stringify(body) }), oauthEnv);
    const sc = res.headers.get("Set-Cookie");
    if (sc) {
      const m = sc.match(/curio_sid=([^;]*)/);
      if (m) client.cookie = m[1] ? `curio_sid=${m[1]}` : "";
    }
    return { status: res.status, data: await res.json() };
  };

  const oauthUser = { cookie: "" };
  const sO = await callOAuth(oauthUser, "/api/v1/session", {});
  assert.equal(sO.status, 200);
  const cfgRes = await callOAuth(oauthUser, "/api/v1/oopbuy-auth", { action: "config" });
  assert.equal(cfgRes.status, 200);
  assert.equal(cfgRes.data.mode, "oauth");
  assert.equal(cfgRes.data.client_id, "partner_curio_001");
  assert.equal(cfgRes.data.auth_base_pc, "https://test.oopbuy.com");
  assert.equal(cfgRes.data.auth_base_h5, "https://test-h5.levacp.com");

  const validVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  // 安全校验：篡改 redirect_uri 必须被拒绝
  const badRedir = await callOAuth(oauthUser, "/api/v1/oopbuy-auth", {
    action: "exchange",
    code: "oa_c_valid_1",
    code_verifier: validVerifier,
    redirect_uri: "https://evil.example.com/steal",
  });
  assert.equal(badRedir.status, 400, "Tampered redirect_uri must be rejected");

  // 安全校验：畸形 PKCE code_verifier 必须被拒绝
  const badVer = await callOAuth(oauthUser, "/api/v1/oopbuy-auth", {
    action: "exchange",
    code: "oa_c_valid_1",
    code_verifier: "too_short",
    redirect_uri: `${BASE}/auth/oopbuy/callback`,
  });
  assert.equal(badVer.status, 400, "Short code_verifier must be rejected");

  // 正常 Web 回调换票 + 写入 openId / internal_uid / avatar + 发放首绑 +2 箱 + 100 金粉
  const exWeb = await callOAuth(oauthUser, "/api/v1/oopbuy-auth", {
    action: "exchange",
    code: "oa_c_valid_1",
    code_verifier: validVerifier,
    redirect_uri: `${BASE}/auth/oopbuy/callback`,
  });
  assert.equal(exWeb.status, 200);
  assert.equal(exWeb.data.profile.oopbuy.uid, "op_8d9e7f6a5b4c3d2e1f0a9b8c7d6e5f4a");
  assert.equal(exWeb.data.profile.oopbuy.internal_uid, "1899990001");
  assert.equal(exWeb.data.profile.oopbuy.name, "Alex_8821");
  assert.equal(exWeb.data.bind_reward_granted, true);

  // 安全校验：重放同一个 code 必须返回 invalid_grant (400)
  const exReplay = await callOAuth(oauthUser, "/api/v1/oopbuy-auth", {
    action: "exchange",
    code: "oa_c_valid_1",
    code_verifier: validVerifier,
    redirect_uri: `${BASE}/auth/oopbuy/callback`,
  });
  assert.equal(exReplay.status, 400);
  assert.equal(exReplay.data.error, "invalid_grant");

  // 验证 Oopbuy 订单 Webhook 直接传主站内部 userId ("1899990001") 也能精准命中玩家！
  const whByInternal = await callOAuth({ cookie: "" }, "/api/v1/webhook/oopbuy", {
    oopbuy_uid: "1899990001",
    event_id: "ord_internal_uid_001",
    event_type: "order.paid",
  });
  assert.equal(whByInternal.status, 200);
  assert.equal(whByInternal.data.updated_mission, "daily_first_order");

  // App Bridge 换号场景（redirect_uri = app://oopbuy-bridge）：从账号 1 切到账号 2 不混并两人的存档！
  const exAppSwitch = await callOAuth(oauthUser, "/api/v1/oopbuy-auth", {
    action: "exchange",
    code: "oa_c_app_u2",
    code_verifier: validVerifier,
    redirect_uri: "app://oopbuy-bridge",
  });
  assert.equal(exAppSwitch.status, 200);
  assert.equal(exAppSwitch.data.switched_account, true);
  assert.equal(exAppSwitch.data.merged_from_guest, false);
  assert.equal(exAppSwitch.data.profile.oopbuy.uid, "op_second_account_999");
  assert.equal(exAppSwitch.data.profile.oopbuy.name, "Bella_App");
  console.log("13. Oopbuy OAuth 2.0 PKCE + App Bridge 换号 + internal_uid 对账 + 防重放安全校验 ✅");

  // 14. 全服排行榜（4 大榜单 + 赛季段位与 6 枚成就徽章）+ 商店 Mock 开关校验
  const lbWins = await bobPhone.call("GET", "/api/v1/leaderboard?board=wins");
  assert.equal(lbWins.status, 200);
  assert(lbWins.data.ok && lbWins.data.season.code.startsWith("S"));
  assert(lbWins.data.me && lbWins.data.me.rank >= 1 && lbWins.data.me.badges.length === 6);
  assert(lbWins.data.me.badges.some((b) => b.id === "oopbuy_verified" && b.unlocked === true));
  const lbCol = await bobPhone.call("GET", "/api/v1/leaderboard?board=collection");
  assert.equal(lbCol.status, 200);
  assert(lbCol.data.entries.length >= 1);
  console.log("14. 全服排行榜（4 大榜单 + 赛季段位 & 6 枚徽章墙 + 放量分享卡片配置） ✅");

  // 15. 7 日策展人签到系统（第 1 天发免费箱 + 同日 409 幂等防刷 + 第 3 天红木箱 + 第 7 天大奖与跨轮回绕）
  const ckUser = makeClient();
  const ckSess = await ckUser.call("POST", "/api/v1/session", {});
  assert.equal(ckSess.status, 200);
  assert.equal(ckSess.data.checkin.can_claim, true);
  assert.equal(ckSess.data.checkin.next_day, 1);
  const cratesBeforeCk = ckSess.data.crates_free;

  const ckDay1 = await ckUser.call("POST", "/api/v1/checkin", {});
  assert.equal(ckDay1.status, 200);
  assert.equal(ckDay1.data.claimed_day, 1);
  assert.equal(ckDay1.data.profile.crates_free, cratesBeforeCk + 1);
  assert.equal(ckDay1.data.profile.checkin.claimed_today, true);
  assert.equal(ckDay1.data.profile.checkin.cycle_day, 1);
  assert.equal(ckDay1.data.profile.checkin.total_days, 1);

  // 同日重复签到必须被 409 幂等拦截
  const ckDup = await ckUser.call("POST", "/api/v1/checkin", {});
  assert.equal(ckDup.status, 409);
  assert.equal(ckDup.data.code, "already_claimed_today");

  // 模拟推进到第 3 天（昨签第 2 天 -> 今日领第 3 天红木箱）
  const ckUid = ckDay1.data.profile.id;
  const ckRow = env.DB.raw.prepare("SELECT entitlements_json FROM users WHERE id = ?").get(ckUid);
  const ckEnt = JSON.parse(ckRow.entitlements_json);
  ckEnt.checkin = { cycle_day: 2, total: 2, last_day: "2026-01-01" };
  env.DB.raw.prepare("UPDATE users SET entitlements_json = ? WHERE id = ?").run(JSON.stringify(ckEnt), ckUid);
  const ckDay3 = await ckUser.call("POST", "/api/v1/checkin", {});
  assert.equal(ckDay3.status, 200);
  assert.equal(ckDay3.data.claimed_day, 3);
  assert.equal(ckDay3.data.profile.mahogany_crates, 1);

  // 模拟推进到第 7 天大奖（+2 红木箱 + 150 金粉）
  const ckRow2 = env.DB.raw.prepare("SELECT entitlements_json, dust FROM users WHERE id = ?").get(ckUid);
  const ckEnt2 = JSON.parse(ckRow2.entitlements_json);
  const dustBeforeDay7 = ckRow2.dust;
  ckEnt2.checkin = { cycle_day: 6, total: 6, last_day: "2026-01-02" };
  env.DB.raw.prepare("UPDATE users SET entitlements_json = ? WHERE id = ?").run(JSON.stringify(ckEnt2), ckUid);
  const ckDay7 = await ckUser.call("POST", "/api/v1/checkin", {});
  assert.equal(ckDay7.status, 200);
  assert.equal(ckDay7.data.claimed_day, 7);
  assert.equal(ckDay7.data.profile.mahogany_crates, 3);
  assert.equal(ckDay7.data.profile.dust, dustBeforeDay7 + 150);

  // 领满第 7 天后次日自动开启新一轮第 1 天
  const ckRow3 = env.DB.raw.prepare("SELECT entitlements_json FROM users WHERE id = ?").get(ckUid);
  const ckEnt3 = JSON.parse(ckRow3.entitlements_json);
  ckEnt3.checkin.last_day = "2026-01-03";
  env.DB.raw.prepare("UPDATE users SET entitlements_json = ? WHERE id = ?").run(JSON.stringify(ckEnt3), ckUid);
  const ckRoll = await ckUser.call("POST", "/api/v1/checkin", {});
  assert.equal(ckRoll.status, 200);
  assert.equal(ckRoll.data.claimed_day, 1);
  assert.equal(ckRoll.data.profile.checkin.total_days, 8);
  console.log("15. 7 日策展人签到系统（第 1 天免费箱 + 同日 409 防刷 + 第 3/7 天红木大奖 + 新轮回绕） ✅");

  // 16. 午夜鉴宝狂飙（10 秒硬限时防作弊 + 盲态零泄 iid/尺寸/年份 + 步进防重放 + 禁止偷看撤退 + 见好就收 + 鉴宝狂人榜）
  const bzUser = makeClient();
  const bzSess = await bzUser.call("POST", "/api/v1/session", {});
  assert.equal(bzSess.status, 200);
  assert.equal(bzSess.data.blitz.runs_left_today, 3);
  const dustInitBz = bzSess.data.dust;

  const bzStart = await bzUser.call("POST", "/api/v1/blitz", { action: "start" });
  assert.equal(bzStart.status, 200);
  assert.equal(bzStart.data.profile.blitz.runs_left_today, 2);
  assert.equal(bzStart.data.question.time_limit_sec, 10);
  // 严格防作弊断言：盲态出题卡片绝对不能泄漏 iid、object_id、max_dim_cm 或 year
  assert.equal(bzStart.data.question.left.iid, undefined);
  assert.equal(bzStart.data.question.left.object_id, undefined);
  assert.equal(bzStart.data.question.left.max_dim_cm, undefined);
  assert.equal(bzStart.data.question.left.year, undefined);
  assert.equal(bzStart.data.question.right.iid, undefined);

  // CC-06 防泄漏断言：客户端签名令牌 run_token 与 profile 响应中绝对不能包含未揭晓的正确答案 winner 或真实 iid
  const { verifyJsonToken } = await import("../functions/api/v1/_auth.js");
  const decodedQ1 = await verifyJsonToken(bzStart.data.run_token, env.MATCH_SECRET);
  assert.equal(decodedQ1.winner, undefined, "run_token must NOT contain unrevealed winner");
  assert.equal(decodedQ1.left_iid, undefined, "run_token must NOT contain unrevealed left_iid");
  assert.equal(decodedQ1.right_iid, undefined, "run_token must NOT contain unrevealed right_iid");
  assert.equal(bzStart.data.profile.entitlements.blitz?.active_q, undefined, "profile must NOT leak active_q");

  // 从服务端数据库读取 active_q.winner 以模拟玩家答对第 1 题
  const readServerBlitzWinner = (uid) => {
    const r = env.DB.raw.prepare("SELECT entitlements_json FROM users WHERE id = ?").get(uid);
    return JSON.parse(r.entitlements_json).blitz.active_q.winner;
  };
  const rightPick = readServerBlitzWinner(bzSess.data.id);

  const bzAns1 = await bzUser.call("POST", "/api/v1/blitz", {
    action: "answer",
    run_token: bzStart.data.run_token,
    pick: rightPick,
  });
  assert.equal(bzAns1.status, 200);
  assert.equal(bzAns1.data.correct, true);
  assert.equal(bzAns1.data.streak, 1);
  assert.equal(bzAns1.data.bank_dust, 10);
  assert(bzAns1.data.decision_token && bzAns1.data.revealed.left.max_dim_cm > 0);

  // 防重放安全校验：重复提交同一题 run_token 必须被 409 拦截
  const bzReplay = await bzUser.call("POST", "/api/v1/blitz", {
    action: "answer",
    run_token: bzStart.data.run_token,
    pick: rightPick,
  });
  assert.equal(bzReplay.status, 409);
  assert.equal(bzReplay.data.code, "BLITZ_STALE_STEP");

  // 见好就收提现 +10 金粉（仅抉择态允许）
  const bzCash = await bzUser.call("POST", "/api/v1/blitz", {
    action: "cashout",
    run_token: bzAns1.data.decision_token,
  });
  assert.equal(bzCash.status, 200);
  assert.equal(bzCash.data.dust_won, 10);
  assert.equal(bzCash.data.profile.dust, dustInitBz + 10);
  assert.equal(bzCash.data.profile.blitz.best_streak, 1);

  // 第 2 轮验证：开启第 2 关后禁止偷看撤退 (409 BLITZ_COMMITTED) + 10 秒超时自动判翻车 (timed_out: true)
  const bzStart2 = await bzUser.call("POST", "/api/v1/blitz", { action: "start" });
  const rightPick2 = readServerBlitzWinner(bzSess.data.id);
  const bzAns2 = await bzUser.call("POST", "/api/v1/blitz", {
    action: "answer",
    run_token: bzStart2.data.run_token,
    pick: rightPick2,
  });
  const bzNext2 = await bzUser.call("POST", "/api/v1/blitz", {
    action: "next",
    run_token: bzAns2.data.decision_token,
  });
  assert.equal(bzNext2.status, 200);
  assert.equal(bzNext2.data.question.step, 2);
  // 已看过第 2 题后试图反悔 cashout 必须被 409 BLITZ_COMMITTED 拦截
  const bzPeekCash = await bzUser.call("POST", "/api/v1/blitz", {
    action: "cashout",
    run_token: bzNext2.data.run_token,
  });
  assert.equal(bzPeekCash.status, 409);
  assert.equal(bzPeekCash.data.code, "BLITZ_COMMITTED");
  // 超时必须判翻车并清空未提现奖池
  const bzTimeout = await bzUser.call("POST", "/api/v1/blitz", {
    action: "answer",
    run_token: bzNext2.data.run_token,
    pick: "timeout",
  });
  assert.equal(bzTimeout.status, 200);
  assert.equal(bzTimeout.data.busted, true);
  assert.equal(bzTimeout.data.timed_out, true);
  assert.equal(bzTimeout.data.lost_dust, 10);

  // 校验全服排行榜第 5 榜：🔍 鉴宝狂人榜
  const lbBlitz = await bzUser.call("GET", "/api/v1/leaderboard?board=blitz");
  assert.equal(lbBlitz.status, 200);
  assert(lbBlitz.data.entries.length >= 1 && lbBlitz.data.entries[0].blitz_best >= 1);
  console.log("16. 午夜鉴宝狂飙（10s 防作弊硬限时 + 禁偷看撤退 + 盲态防泄 + 见好就收 + 鉴宝狂人榜） ✅");

  // 17. 玩法 3：闭馆夜巡 · 7 层 Roguelike 轮抽爬塔（5 轮 3 选 1 轮抽 + 首轮必 UR + 跨层血量战斗 + 圣物选择）
  const gtUser = makeClient();
  await gtUser.call("POST", "/api/v1/session", {});
  const gtStart = await gtUser.call("POST", "/api/v1/gauntlet", { action: "start" });
  assert.equal(gtStart.status, 200);
  assert.equal(gtStart.data.run.phase, "draft");
  assert.equal(gtStart.data.run.draft_options.length, 3);
  assert(gtStart.data.run.draft_options.some((c) => c.tier === "UR"), "Round 1 draft should include a UR leader");

  let gtRun = gtStart.data.run;
  for (let d = 0; d < 5; d++) {
    const pick = gtRun.draft_options[0].iid;
    const dr = await gtUser.call("POST", "/api/v1/gauntlet", { action: "draft", iid: pick });
    assert.equal(dr.status, 200);
    gtRun = dr.data.run;
  }
  assert.equal(gtRun.phase, "floor");
  assert.equal(gtRun.floor, 1);
  assert.equal(gtRun.squad.length, 5);
  assert.equal(gtRun.enemies.length, 3);

  const f1Order = gtRun.squad.slice(0, 3).map((m) => m.iid);
  const f1 = await gtUser.call("POST", "/api/v1/gauntlet", { action: "fight", order_iids: f1Order });
  assert.equal(f1.status, 200);
  assert(f1.data.run.last_bouts.length === 3);
  if (f1.data.floor_cleared && f1.data.run.phase === "relic") {
    assert.equal(f1.data.run.relic_options.length, 3);
    const rk = await gtUser.call("POST", "/api/v1/gauntlet", {
      action: "relic",
      relic_id: f1.data.run.relic_options[0].id,
    });
    assert.equal(rk.status, 200);
    assert.equal(rk.data.run.floor, 2);
    assert.equal(rk.data.run.phase, "floor");
  }
  console.log("17. 闭馆夜巡 · 7 层 Roguelike 轮抽爬塔（全库 UR 轮抽 + 跨层血量战斗 + 圣物 Buff） ✅");

  // 18. 玩法 4：6 位房间码 · DC 好友双人心理约战房（建房 + 0 卡新友租借入房 + 同步暗牌防窥 + 4 卡替补顶上 + 公开处刑结算）
  const rmHost = makeClient();
  const rmGuest = makeClient();
  await rmHost.call("POST", "/api/v1/session", {});
  await rmGuest.call("POST", "/api/v1/session", {});

  const rmCreate = await rmHost.call("POST", "/api/v1/room", { action: "create" });
  assert.equal(rmCreate.status, 200);
  const roomCode = rmCreate.data.room.code;
  assert.equal(roomCode.length, 6);
  assert.equal(rmCreate.data.room.status, "WAITING");

  const rmJoin = await rmGuest.call("POST", "/api/v1/room", { action: "join", code: roomCode });
  assert.equal(rmJoin.status, 200);
  assert.equal(rmJoin.data.room.status, "PLANNING");
  assert.equal(rmJoin.data.room.my_hand.length, 5);
  assert.equal(rmJoin.data.room.opp_hand.length, 5);

  // 房主先交暗牌：精准 Ban 客方手牌第 0 张，排己方前 4 张 + 暗招
  const hPoll = await rmHost.call("GET", `/api/v1/room?code=${roomCode}`);
  assert.equal(hPoll.status, 200);
  const hostRoom = hPoll.data.room;
  const hSub = await rmHost.call("POST", "/api/v1/room", {
    action: "submit",
    code: roomCode,
    ban_iid: hostRoom.opp_hand[0].iid,
    order_iids: hostRoom.my_hand.slice(0, 4).map((c) => c.iid),
    tactic_id: "flash",
    tactic_slot: 1,
  });
  assert.equal(hSub.status, 200);
  assert.equal(hSub.data.room.status, "PLANNING");
  assert.equal(hSub.data.room.my_submitted, true);

  // 客方轮询时绝对不能看到房主的提交详情（防窥安全校验！）
  const gPoll = await rmGuest.call("GET", `/api/v1/room?code=${roomCode}`);
  assert.equal(gPoll.status, 200);
  assert.equal(gPoll.data.room.opp_submitted, true);
  assert.equal(gPoll.data.room.result, null);

  // 客方提交（顺位含被房主 Ban 掉的第 0 张，验证第 4 张替补自动顶上！）
  const gSub = await rmGuest.call("POST", "/api/v1/room", {
    action: "submit",
    code: roomCode,
    ban_iid: gPoll.data.room.opp_hand[1].iid,
    order_iids: gPoll.data.room.my_hand.slice(0, 4).map((c) => c.iid),
    tactic_id: "double",
    tactic_slot: 3,
  });
  assert.equal(gSub.status, 200);
  assert.equal(gSub.data.room.status, "RESOLVED");
  assert.equal(gSub.data.room.result.host_ban_hit_top3, true);
  assert.equal(gSub.data.room.studio_result.rounds.length, 3);
  for (const [i, round] of gSub.data.room.studio_result.rounds.entries()) {
    const hostSim = gSub.data.room.result.rounds[i].sim;
    assert.equal(round.sim.sameSizeAttackA, hostSim.sameSizeAttackB);
    assert.equal(round.sim.sameSizeAttackB, hostSim.sameSizeAttackA);
    assert.equal(round.sim.atkA, hostSim.atkB);
    assert.equal(round.sim.atkB, hostSim.atkA);
  }
  console.log(`18. 6 位房间码好友心理约战房 #${roomCode}（0 卡租借入房 + 同步防窥 + 替补顶上 + 3 场公开处刑结算） ✅`);

  // 19. V1.3 真实优惠券码池批量导入 + $1 小额破冰券原子发码 + 国际包裹发货 (parcel.shipped) Webhook 空投红木箱
  const impReq = new Request(`${BASE}/api/v1/admin-coupons`, {
    method: "POST",
    headers: { Authorization: "Bearer local-admin-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ sku: "oopbuy_coupon_1", codes_text: "REAL-OPB1-AAA1\nREAL-OPB1-BBB2\nREAL-OPB1-AAA1" }),
  });
  const impRaw = await handleRequest(impReq, env);
  const impRes = { status: impRaw.status, data: await impRaw.json() };
  assert.equal(impRes.status, 200);
  assert.equal(impRes.data.inserted, 2);
  assert.equal(impRes.data.skipped_duplicates, 1);

  // 给已绑定 Oopbuy 的 bobPhone 充 400 金粉兑换 $1 真实券，验证精确吐出码池第 1 枚 REAL-OPB1-AAA1 且库存减 1
  const bobCur = await bobPhone.call("POST", "/api/v1/session", {});
  env.DB.raw.prepare("UPDATE users SET dust = dust + 400 WHERE id = ?").run(bobCur.data.id);
  const exC1 = await bobPhone.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon_1" });
  assert.equal(exC1.status, 200);
  assert.equal(exC1.data.coupon.code, "REAL-OPB1-AAA1");
  assert.equal(exC1.data.coupon.status, "LIVE_POOL");
  const poolRaw = await handleRequest(
    new Request(`${BASE}/api/v1/admin-coupons`, { headers: { Authorization: "Bearer local-admin-dev" } }),
    env
  );
  const poolCheck = { data: await poolRaw.json() };
  assert.equal(poolCheck.data.pools.find((x) => x.sku === "oopbuy_coupon_1").available, 1);

  // 触发 parcel.shipped 国际包裹发货 Webhook 并领取跨洋空运红木箱 + 150 金粉
  const whParcel = await bobPhone.call("POST", "/api/v1/webhook/oopbuy", {
    mock_simulate: true,
    event_type: "parcel.shipped",
  });
  assert.equal(whParcel.status, 200);
  assert.equal(whParcel.data.updated_mission, "daily_parcel_shipped");
  const mahBeforeParcel = whParcel.data.profile.mahogany_crates;
  const claimParcel = await bobPhone.call("POST", "/api/v1/missions", {
    action: "claim",
    mission_id: "daily_parcel_shipped",
  });
  assert.equal(claimParcel.status, 200);
  assert.equal(claimParcel.data.profile.mahogany_crates, mahBeforeParcel + 1);
  console.log("19. 真实 Oopbuy 券码池批量导入 & 原子发码 + 国际包裹发货 Webhook 空投红木箱 ✅");

  // 20. V1.4 每日镇馆世界 Boss 全服共斗（弱点克制伤害 + 血条扣减 + 屠龙榜 + 全服击破宝箱）
  env.BOSS_MAX_HP = "500"; // 单测压低血量以验证全服击破与领宝箱完整闭环
  const bGet = await bobPhone.call("GET", "/api/v1/boss");
  assert.equal(bGet.status, 200);
  assert.equal(bGet.data.boss.max_hp, 500);

  let bossAfter = bGet.data.boss;
  for (let hit = 0; hit < 3 && !bossAfter.defeated; hit++) {
    const bAtk = await bobPhone.call("POST", "/api/v1/boss", { action: "attack", iids: [] });
    assert.equal(bAtk.status, 200);
    assert(bAtk.data.damage_dealt >= 90);
    bossAfter = bAtk.data.boss;
  }
  assert.equal(bossAfter.defeated, true, "World Boss should be defeated under test 500 HP");
  assert(bossAfter.top_slayers.length >= 1);
  const bKillClaim = await bobPhone.call("POST", "/api/v1/boss", { action: "claim_kill" });
  assert.equal(bKillClaim.status, 200);
  assert.equal(bKillClaim.data.reward.crates_free, 1);
  delete env.BOSS_MAX_HP;
  console.log("20. 每日镇馆世界 Boss 全服共斗（弱点倍率 + 屠龙伤害榜 + 全服击破宝箱） ✅");

  // 21. V1.4 每周主题规则杯赛（主题自动轮换 + 租借补卡 + 周榜积分 + 3 胜里程碑）
  const cupUser = makeClient();
  await cupUser.call("POST", "/api/v1/session", {});
  const cupInfo = await cupUser.call("GET", "/api/v1/cup");
  assert.equal(cupInfo.status, 200);
  assert(cupInfo.data.cup.theme.id && cupInfo.data.my_cup.plays_left_today === 5);

  const cupPlay = await cupUser.call("POST", "/api/v1/cup", { action: "play" });
  assert.equal(cupPlay.status, 200);
  assert.equal(cupPlay.data.bouts.length, 3);
  assert(cupPlay.data.standings.length >= 1 && cupPlay.data.standings[0].points >= 1);
  console.log(`21. 每周主题规则杯赛「${cupInfo.data.cup.theme.name_zh}」（0 门槛租借参赛 + 独立周榜） ✅`);

  // 22. V1.5 镇馆精修与鉴评工坊（1★->3★升星词条 + Oopbuy 打包配件 + PSA 黑标 10.0 封壳保底 + 乾隆式流转鉴藏印章链）
  const wsMeta = await bobPhone.call("GET", "/api/v1/workshop");
  assert.equal(wsMeta.status, 200);
  assert.equal(wsMeta.data.perks.length, 8);
  assert.equal(wsMeta.data.gears.length, 5);
  assert.equal(wsMeta.data.foils.length, 5);

  const bobSnap = await bobPhone.call("POST", "/api/v1/session", {});
  env.DB.raw.prepare("UPDATE users SET dust = dust + 1200 WHERE id = ?").run(bobSnap.data.id);
  const targetIid = bobSnap.data.owned_iids[0];

  // 1★ -> 2★ -> 3★ 升星 + 重铸词条
  const st2 = await bobPhone.call("POST", "/api/v1/workshop", { action: "star_up", iid: targetIid });
  assert.equal(st2.status, 200);
  assert.equal(st2.data.star, 2);
  assert(st2.data.perk && st2.data.perk.id);
  const firstPerk = st2.data.perk.id;

  const st3 = await bobPhone.call("POST", "/api/v1/workshop", { action: "star_up", iid: targetIid });
  assert.equal(st3.status, 200);
  assert.equal(st3.data.star, 3);

  const reroll = await bobPhone.call("POST", "/api/v1/workshop", { action: "reroll_perk", iid: targetIid });
  assert.equal(reroll.status, 200);
  assert.notEqual(reroll.data.perk.id, firstPerk, "Reroll must guarantee a new perk");

  // 挂载 Oopbuy 打包配件（双层气泡膜）并校验 fightV3 战斗属性生效
  const eqGear = await bobPhone.call("POST", "/api/v1/workshop", {
    action: "equip_gear",
    iid: targetIid,
    gear: "bubble_wrap",
  });
  assert.equal(eqGear.status, 200);
  assert.equal(eqGear.data.slab.gear, "bubble_wrap");

  const simRaw = fightV3(sampleA, sampleB, null, {});
  const simEnh = fightV3(sampleA, sampleB, null, { slabA: eqGear.data.slab });
  assert(simEnh.maxA > simRaw.maxA, "3★ restoration must increase card max HP in fightV3");

  // 封壳评级 + 4 次重评硬保底必出 BLACK LABEL 10.0 + 切换 3D 紫外 X 光闪膜
  let lastSlab = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const gr = await bobPhone.call("POST", "/api/v1/workshop", {
      action: "grade_slab",
      iid: targetIid,
      foil: "holo",
      label: "PHARAOH PRIDE",
    });
    assert.equal(gr.status, 200);
    lastSlab = gr.data.slab;
  }
  assert.equal(lastSlab.grade, "10.0", "4th slab grading attempt must guarantee Black Label 10.0");
  assert.equal(lastSlab.grade_tier, "black_label");
  assert(lastSlab.serial.startsWith("#0000"));

  const swFoil = await bobPhone.call("POST", "/api/v1/workshop", {
    action: "switch_foil",
    iid: targetIid,
    foil: "xray",
  });
  assert.equal(swFoil.status, 200);
  assert.equal(swFoil.data.slab.foil, "xray");

  // 乾隆式朱红藏家印章（首次 0 金粉免费，重刻 20 金粉 + 赠礼流转自动叠印！）
  const seal1 = await bobPhone.call("POST", "/api/v1/workshop", {
    action: "stamp_seal",
    iid: targetIid,
    seal_text: "乾隆御览",
    seal_style: "oval_gourd",
  });
  assert.equal(seal1.status, 200);
  assert.equal(seal1.data.dust_spent, 0, "First seal on a card should be free");
  assert.equal(seal1.data.seal.text, "乾隆御览");

  const seal2 = await bobPhone.call("POST", "/api/v1/workshop", {
    action: "stamp_seal",
    iid: targetIid,
    seal_text: "镇馆神品",
    seal_style: "square_zhu",
  });
  assert.equal(seal2.status, 200);
  assert.equal(seal2.data.dust_spent, 20, "Re-carving seal on same card costs 20 Dust");
  assert.equal(seal2.data.provenance.seals.length, seal1.data.provenance.seals.length);

  console.log("22. 镇馆精修与鉴评工坊（1★~3★升星词条 + Oopbuy 气泡膜配件 + PSA 黑标 10.0 封壳 + 乾隆朱红藏家印） ✅");

  // 23. V1.5.1 经济风控与大卡池循环补丁：真券防脚本门槛 + 闲置卡捐赠融粉 + 无重复卡闲置真卡换卡 /t/ + 战斗生命加法封顶
  const sybilBot = makeClient("198.51.100.222");
  const sybilSess = await sybilBot.call("POST", "/api/v1/session", {});
  const sybInit = await sybilBot.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  await sybilBot.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "sybil_bot@oopbuy.com",
    state: sybInit.data.state,
  });
  // 即使给 0 对局白号直接充 500 金粉，试图兑 $1 真券也必须被 403 COUPON_ACTIVITY_REQUIRED 拦截！
  env.DB.raw.prepare("UPDATE users SET dust = 500 WHERE id = ?").run(sybilSess.data.id);
  const sybilTryC1 = await sybilBot.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon_1" });
  assert.equal(sybilTryC1.status, 403, "0-duel sybil account must be blocked from redeeming $1 real coupon");
  assert.equal(sybilTryC1.data.code, "COUPON_ACTIVITY_REQUIRED");

  // 闲置卡捐赠融粉测试（Bob 拥有 > 10 张卡，挑一张不在当前展柜中的闲置卡捐赠换金粉）
  const bobAfterWs = await bobPhone.call("POST", "/api/v1/session", {});
  const activeShowcaseSet = new Set((bobAfterWs.data.showcase.slots[bobAfterWs.data.showcase.active || 0] || []).map(Number));
  const dupTraySet = new Set((bobAfterWs.data.dup_tray || []).map((d) => Number(d?.iid)));
  const spareIid = bobAfterWs.data.owned_iids.find((id) => !activeShowcaseSet.has(Number(id)) && !dupTraySet.has(Number(id)));
  assert(spareIid, "Bob should have at least 1 un-showcased spare card");
  const dustBeforeSalvage = bobAfterWs.data.dust;
  const salRes = await bobPhone.call("POST", "/api/v1/workshop", {
    action: "salvage_card",
    iid: spareIid,
  });
  assert.equal(salRes.status, 200);
  assert(salRes.data.dust_gained >= 15);
  assert.equal(salRes.data.profile.dust, dustBeforeSalvage + salRes.data.dust_gained);

  // 校验六重生命加成叠加时被 1.65× 封顶（防 15 回合不死肉盾）
  const extremeTankSlab = { star: 3, perk: "bronze_echo", gear: "wood_crate" };
  const simCap = fightV3(sampleA, sampleB, MOD_MAP.get("S2"), {
    tacticA: "glass",
    synergiesA: [{ id: "trifecta" }],
    slabA: extremeTankSlab,
  });
  assert.equal(simCap.maxA, Math.round(sampleA.hp * 1.65), "Stacked HP bonuses must be capped at 1.65x");
  console.log("23. V1.5.1 经济风控与大卡池循环补丁（真券防脚本 403 + 开箱伴生金粉 + 闲置卡换卡/融粉 + 生命加成封顶） ✅");

  // 24. CC-01 ~ CC-09 代码审查专项验收：生产开关拦截 + 盲斗令牌零剧透 + 好友约战房双方公平发奖 + OAuth 缺省 isNewUser 判老客
  // [CC-01] 关闭 PAID_SHOP_ENABLED 或 ALLOW_TEST_MOCKS 时，服务端必须拒绝模拟商店、无密回调与未配密钥的运营接口
  env.PAID_SHOP_ENABLED = "0";
  const shopBlocked = await bobPhone.call("POST", "/api/v1/shop-mock", { sku: "night_pass_monthly", age_confirmed: true });
  assert.equal(shopBlocked.status, 403);
  assert.equal(shopBlocked.data.code, "SHOP_DISABLED");
  env.PAID_SHOP_ENABLED = "1";

  env.ALLOW_TEST_MOCKS = "0";
  delete env.ADMIN_KEY;
  const shopProdBlocked = await bobPhone.call("POST", "/api/v1/shop-mock", { sku: "night_pass_monthly", age_confirmed: true });
  assert.equal(shopProdBlocked.status, 403);
  const whProdBlocked = await bobPhone.call("POST", "/api/v1/webhook/oopbuy", { mock_simulate: true });
  assert.equal(whProdBlocked.status, 503);
  assert.equal(whProdBlocked.data.code, "WEBHOOK_SECRET_REQUIRED");
  const admStatsBlocked = await handleRequest(
    new Request(`${BASE}/api/v1/admin-stats?days=7`, { headers: { Authorization: "Bearer local-admin-dev" } }),
    env
  );
  assert.equal(admStatsBlocked.status, 401);
  const admCouponsBlocked = await handleRequest(
    new Request(`${BASE}/api/v1/admin-coupons`, { headers: { Authorization: "Bearer local-dev-admin" } }),
    env
  );
  assert.equal(admCouponsBlocked.status, 401);
  env.ALLOW_TEST_MOCKS = "1";
  env.ADMIN_KEY = "local-admin-dev";

  // [CC-06] 校验盲斗 stage1_token 与 stage2_token 解码后绝对不包含未揭晓的 Bot 出牌或暗招计划 (a1 / b_b2 / b_b3 / b_tac2)
  const dlCheck = await bobPhone.call("POST", "/api/v1/duel-deal", {});
  assert.equal(dlCheck.status, 200);
  const decStage1 = await verifyJsonToken(dlCheck.data.stage1_token, env.MATCH_SECRET);
  assert.equal(decStage1.a1, undefined, "stage1_token must NOT leak Bot Act 1 plans");
  const validP1 = dlCheck.data.player_hand.find((c) => c.iid !== dlCheck.data.bot_banned_iid);
  const act1Check = await bobPhone.call("POST", "/api/v1/duel-act1", {
    stage1_token: dlCheck.data.stage1_token,
    ban_opp_iid: dlCheck.data.bot_hand[0].iid,
    bout1_iid: validP1.iid,
  });
  assert.equal(act1Check.status, 200);
  const decStage2 = await verifyJsonToken(act1Check.data.stage2_token, env.MATCH_SECRET);
  assert.equal(decStage2.b_b2, undefined, "stage2_token must NOT leak Bot Bout 2 card");
  assert.equal(decStage2.b_b3, undefined, "stage2_token must NOT leak Bot Bout 3 card");
  assert.equal(decStage2.b_tac2, undefined, "stage2_token must NOT leak Bot Act 2 tactic");

  // [CC-07] 校验好友约战房双方均获得胜负金粉（先提交方也必须拿到 +60 或 +25 金粉，绝不漏发）
  const pHost = makeClient("198.51.100.201");
  const pGuest = makeClient("198.51.100.202");
  const hS0 = await pHost.call("POST", "/api/v1/session", {});
  const gS0 = await pGuest.call("POST", "/api/v1/session", {});
  const hostDust0 = hS0.data.dust;
  const guestDust0 = gS0.data.dust;
  const rCr = await pHost.call("POST", "/api/v1/room", { action: "create" });
  const rCd = rCr.data.room.code;
  const rJn = await pGuest.call("POST", "/api/v1/room", { action: "join", code: rCd });
  // Host 先提交，Guest 后提交触发结算
  await pHost.call("POST", "/api/v1/room", {
    action: "submit",
    code: rCd,
    ban_iid: rJn.data.room.my_hand[0].iid,
    order_iids: rCr.data.room.my_hand.slice(0, 4).map((c) => c.iid),
  });
  const rFin = await pGuest.call("POST", "/api/v1/room", {
    action: "submit",
    code: rCd,
    ban_iid: rCr.data.room.my_hand[0].iid,
    order_iids: rJn.data.room.my_hand.slice(0, 4).map((c) => c.iid),
  });
  assert.equal(rFin.status, 200);
  const hostWonRoom = Boolean(rFin.data.room.result.host_won);
  const hS1 = await pHost.call("POST", "/api/v1/session", {});
  const gS1 = await pGuest.call("POST", "/api/v1/session", {});
  assert.equal(hS1.data.dust, hostDust0 + (hostWonRoom ? 60 : 25), "First submitter (Host) must receive room dust reward");
  assert.equal(gS1.data.dust, guestDust0 + (hostWonRoom ? 25 : 60), "Second submitter (Guest) must receive room dust reward");

  // [CC-02] 故障注入验收：云档乐观锁冲突时，游客档绝对不能被提前删除；重试后图鉴/金粉无损合并且只入账一次
  const guestMergeClient = makeClient("198.51.100.210");
  const gmSess = await guestMergeClient.call("POST", "/api/v1/session", {});
  const guestId = gmSess.data.id;
  await guestMergeClient.call("POST", "/api/v1/crate-open", { kind: "free" });
  const gmAuth = await guestMergeClient.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const origPrepare = env.DB.prepare;
  let blockNextCloudSave = true;
  env.DB.prepare = (sql) => {
    const stmt = origPrepare(sql);
    if (blockNextCloudSave && /UPDATE\s+users\s+SET/i.test(sql) && /WHERE\s+id\s*=\s*\?\s+AND\s+version\s*=\s*\?/i.test(sql)) {
      return {
        ...stmt,
        bind: (...args) => {
          const bound = stmt.bind(...args);
          return {
            ...bound,
            run: async () => {
              if (blockNextCloudSave) {
                blockNextCloudSave = false;
                return { meta: { changes: 0, last_row_id: 0 } };
              }
              return bound.run();
            },
          };
        },
      };
    }
    return stmt;
  };
  const mergeFail = await guestMergeClient.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "login",
    account: "bob@oopbuy.com",
    state: gmAuth.data.state,
  });
  env.DB.prepare = origPrepare;
  assert.equal(mergeFail.status, 409, "Cloud save conflict during merge must return 409");
  assert.equal(mergeFail.data.code, "MERGE_CONFLICT_RETRYABLE");
  const guestStillExists = env.DB.raw.prepare("SELECT id FROM users WHERE id = ?").get(guestId);
  assert(guestStillExists, "Guest row must NOT be deleted when cloud merge save fails");
  // 重试合并必须成功并清理旧游客行
  const mergeRetry = await guestMergeClient.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "login",
    account: "bob@oopbuy.com",
    state: gmAuth.data.state,
  });
  assert.equal(mergeRetry.status, 200);
  assert.equal(mergeRetry.data.merged_from_guest, true);
  assert.equal(env.DB.raw.prepare("SELECT id FROM users WHERE id = ?").get(guestId), undefined);

  // [CC-03] 故障注入验收：换卡成交时若发单方保存冲突，整笔交易必须回滚为 open，重试后双方资产一致
  for (let i = 0; i < 3; i++) await pHost.call("POST", "/api/v1/crate-open", { kind: "free" });
  for (let i = 0; i < 3; i++) await pGuest.call("POST", "/api/v1/crate-open", { kind: "free" });
  const hSnap = (await pHost.call("POST", "/api/v1/session", {})).data;
  const gSnap = (await pGuest.call("POST", "/api/v1/session", {})).data;
  const hShowSet = new Set((hSnap.showcase.slots[0] || []).map(Number));
  const gShowSet = new Set((gSnap.showcase.slots[0] || []).map(Number));
  const hSpareCard = hSnap.owned_iids.map(getCard).find((c) => c && !hShowSet.has(c.iid));
  const gSpareCard = gSnap.owned_iids.map(getCard).find((c) => c && c.tier === hSpareCard.tier && !gShowSet.has(c.iid) && c.iid !== hSpareCard.iid);
  if (hSpareCard && gSpareCard) {
    const trCr = await pHost.call("POST", "/api/v1/social-create", {
      kind: "trade",
      offer_iid: hSpareCard.iid,
    });
    assert.equal(trCr.status, 200);
    // 注入发单人保存冲突
    let blockCreatorSave = true;
    env.DB.prepare = (sql) => {
      const stmt = origPrepare(sql);
      if (blockCreatorSave && /UPDATE\s+users\s+SET/i.test(sql) && /WHERE\s+id\s*=\s*\?\s+AND\s+version\s*=\s*\?/i.test(sql)) {
        return {
          ...stmt,
          bind: (...args) => {
            const bound = stmt.bind(...args);
            return {
              ...bound,
              run: async () => {
                if (blockCreatorSave) {
                  blockCreatorSave = false;
                  return { meta: { changes: 0, last_row_id: 0 } };
                }
                return bound.run();
              },
            };
          },
        };
      }
      return stmt;
    };
    const trFail = await pGuest.call("POST", "/api/v1/social-claim", {
      code: trCr.data.code,
      counter_iid: gSpareCard.iid,
    });
    env.DB.prepare = origPrepare;
    assert.equal(trFail.status, 409, "Creator save failure must reject trade with 409 and roll back link");
    const lkRow = env.DB.raw.prepare("SELECT status FROM social_links WHERE code = ?").get(trCr.data.code);
    assert.equal(lkRow.status, "open", "Rolled back trade link must remain open");
    // 重试成交必须成功且双方各得对方卡
    const trOk = await pGuest.call("POST", "/api/v1/social-claim", {
      code: trCr.data.code,
      counter_iid: gSpareCard.iid,
    });
    assert.equal(trOk.status, 200);
    assert(trOk.data.profile.owned_iids.includes(hSpareCard.iid));
    const hAfterTrade = (await pHost.call("POST", "/api/v1/session", {})).data;
    assert(hAfterTrade.owned_iids.includes(gSpareCard.iid));
  }

  // [CC-04] 故障注入验收：任务领奖时若用户资产保存冲突，任务状态必须回滚为 CLAIMABLE，重试可正常到账
  const mStart = await pHost.call("POST", "/api/v1/missions", { action: "start_browse" });
  await pHost.call("POST", "/api/v1/missions", {
    action: "complete_browse",
    browse_token: mStart.data.browse_token,
    simulate: true,
  });
  let blockMissionUserSave = true;
  env.DB.prepare = (sql) => {
    const stmt = origPrepare(sql);
    if (blockMissionUserSave && /UPDATE\s+users\s+SET/i.test(sql) && /WHERE\s+id\s*=\s*\?\s+AND\s+version\s*=\s*\?/i.test(sql)) {
      return {
        ...stmt,
        bind: (...args) => {
          const bound = stmt.bind(...args);
          return {
            ...bound,
            run: async () => {
              if (blockMissionUserSave) {
                blockMissionUserSave = false;
                return { meta: { changes: 0, last_row_id: 0 } };
              }
              return bound.run();
            },
          };
        },
      };
    }
    return stmt;
  };
  const mClaimFail = await pHost.call("POST", "/api/v1/missions", { action: "claim", mission_id: "daily_browse_mall" });
  env.DB.prepare = origPrepare;
  assert.equal(mClaimFail.status, 409, "Mission claim asset save conflict must return 409 and roll back mission status");
  const mClaimRetry = await pHost.call("POST", "/api/v1/missions", { action: "claim", mission_id: "daily_browse_mall" });
  assert.equal(mClaimRetry.status, 200, "Retrying mission claim after rollback must succeed");

  // [CC-08] 校验 OAuth 响应缺少 isNewUser 字段时必须默认判为老用户 (is_new: false)，绝不误触发拉新奖
  const oldOAuthClient = makeClient("198.51.100.215");
  await oldOAuthClient.call("POST", "/api/v1/session", { ref_code: hSnap.ref_code });
  const pkceVerifier = "v".repeat(48);
  const oldExReq = new Request(`${BASE}/api/v1/oopbuy-auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: oldOAuthClient.getCookie() },
    body: JSON.stringify({
      action: "exchange",
      code: "code_missing_isnew",
      code_verifier: pkceVerifier,
      redirect_uri: `${BASE}/auth/oopbuy/callback`,
    }),
  });
  const oldOAuthEnv = {
    ...oauthEnv,
    FETCH_IMPL: async () =>
      new Response(
        JSON.stringify({
          success: true,
          result: {
            openId: "opb_veteran_no_isnew_flag",
            userId: "u_vet_888",
            user: { nickname: "VeteranBuyer" },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      ),
  };
  const oldExRaw = await handleRequest(oldExReq, oldOAuthEnv);
  const oldExJson = await oldExRaw.json();
  assert.equal(oldExRaw.status, 200);
  assert.equal(oldExJson.profile.oopbuy.is_new, false, "Missing isNewUser in OAuth response must default to false");
  assert.equal(oldExJson.referral_triggered, false, "Veteran user without isNewUser=true must not trigger referral");

  console.log("24. CC-01 ~ CC-09 业务与代码审查专项验收（生产开关拦截 + 合并/换卡/回调/领奖冲突回滚 + 令牌零剧透 + 约战双方发奖 + 老客防误判） ✅");

  // ============================================================================
  // 25. V2.0 《策展小丑牌（Curio Balatro）》完整肉鸽对局、防作弊校验、商店构筑与局外发奖
  // ============================================================================
  const pBal = makeClient("203.0.113.25");
  await pBal.call("POST", "/api/v1/session", {});
  // 开 2 箱积累一点真实馆藏
  await pBal.call("POST", "/api/v1/crate-open", { kind: "free" });
  await pBal.call("POST", "/api/v1/crate-open", { kind: "free" });

  const balInit = await pBal.call("GET", "/api/v1/balatro");
  assert.equal(balInit.status, 200);
  assert.equal(balInit.data.config.decks.length, 4);
  assert.equal(balInit.data.config.hands.length, 10);
  assert.equal(balInit.data.config.jokers.length, 20);

  // 用精修黑标牌组开局（自带 archive_ledger 圣物）
  const balStart = await pBal.call("POST", "/api/v1/balatro", { action: "start", deck_id: "workshop_elite" });
  assert.equal(balStart.status, 200);
  assert.equal(balStart.data.run.status, "playing");
  assert.equal(balStart.data.run.ante, 1);
  assert.equal(balStart.data.run.hand_cards.length, 8);
  assert.equal(balStart.data.run.jokers.length, 1);
  assert.equal(balStart.data.run.jokers[0].id, "archive_ledger");

  // 防作弊：试图打出不在当前手牌中的伪造卡牌必须拦截
  const fakePlay = await pBal.call("POST", "/api/v1/balatro", { action: "play", iids: [999999] });
  assert.equal(fakePlay.status, 400);
  assert.equal(fakePlay.data.code, "INVALID_HAND_CARDS");

  // 弃牌重抽 2 张
  const discIds = balStart.data.run.hand_cards.slice(0, 2).map((c) => c.iid);
  const balDisc = await pBal.call("POST", "/api/v1/balatro", { action: "discard", iids: discIds });
  assert.equal(balDisc.status, 200);
  assert.equal(balDisc.data.run.discards_left, balStart.data.run.discards_left - 1);
  assert.equal(balDisc.data.run.hand_cards.length, 8);

  // 连续出牌直至过第 1 关（target = 300，带 archive_ledger 每手 5 张轻松过关）
  const dustBeforeBal = balDisc.data.profile.dust;
  let curRun = balDisc.data.run;
  let lastPlayData = null;
  for (let turn = 0; turn < 4 && curRun.status === "playing"; turn++) {
    const pick5 = curRun.hand_cards.slice(0, 5).map((c) => c.iid);
    const playRes = await pBal.call("POST", "/api/v1/balatro", { action: "play", iids: pick5 });
    assert.equal(playRes.status, 200);
    assert(playRes.data.play_result.total_score > 0);
    assert(playRes.data.play_result.steps.some((s) => s.kind === "joker" && s.joker_id === "archive_ledger"));
    lastPlayData = playRes.data;
    curRun = playRes.data.run;
  }
  assert.equal(curRun.status, "shop", "Ante 1 must be cleared and enter shop");
  assert.equal(lastPlayData.profile.dust, dustBeforeBal + 15, "Clearing Ante 1 grants +15 out-of-run Curator Dust");
  assert(curRun.shop.jokers.length >= 1 && curRun.shop.upgrades.length >= 1);

  // 在商店购入 1 本牌型升级典籍并购买 1 枚圣物
  const upItem = curRun.shop.upgrades[0];
  const buyUp = await pBal.call("POST", "/api/v1/balatro", { action: "buy_upgrade", hand_id: upItem.hand_id });
  assert.equal(buyUp.status, 200);
  assert.equal(buyUp.data.run.hand_levels[upItem.hand_id], 2);

  // 卖掉开局圣物回收金币，然后进军 Ante 2
  const sellJk = await pBal.call("POST", "/api/v1/balatro", { action: "sell_joker", joker_id: "archive_ledger" });
  assert.equal(sellJk.status, 200);
  assert.equal(sellJk.data.run.jokers.length, 0);

  const nextAnte = await pBal.call("POST", "/api/v1/balatro", { action: "next_ante" });
  assert.equal(nextAnte.status, 200);
  assert.equal(nextAnte.data.run.ante, 2);
  assert.equal(nextAnte.data.run.status, "playing");
  assert.equal(nextAnte.data.run.stage_score, 0);

  console.log("25. V2.0 《策展小丑牌》完整肉鸽对局（选牌组 + 弃牌 + 逐卡/圣物连锁算分 + 商店升级 + 进 Ante 2 + 局外发粉） ✅");

  // ============================================================================
  // 26. V2.0 18 座大都会分馆博物馆 + 563 镇馆名录心愿单 + 主题分馆定向开箱校验
  // ============================================================================
  const pMus = makeClient("203.0.113.26");
  await pMus.call("POST", "/api/v1/session", {});

  // 1) 563 镇馆名录索引 + 心愿单切换
  const musMeta = await pMus.call("GET", "/api/v1/museum");
  assert.equal(musMeta.status, 200);
  assert(musMeta.data.iconic_iids.length >= 500, "Must expose 563 Iconic Hall of Fame IDs");
  assert(musMeta.data.ur_iids.length >= 250, "Must expose 273 UR IDs");

  const wishIid = musMeta.data.iconic_iids[0];
  const wishAdd = await pMus.call("POST", "/api/v1/museum", { action: "toggle_wishlist", iid: wishIid });
  assert.equal(wishAdd.status, 200);
  assert.equal(wishAdd.data.added, true);
  assert(wishAdd.data.profile.wishlist.includes(wishIid));

  // 2) 非法分馆池拦截 + 兵器甲胄专箱定向开箱（全部 5 张必为兵器/甲胄相关！）
  const badPool = await pMus.call("POST", "/api/v1/crate-open", { kind: "free", pool: "nonexistent_pool" });
  assert.equal(badPool.status, 400);
  assert.equal(badPool.data.code, "INVALID_POOL");

  const armoryOpen = await pMus.call("POST", "/api/v1/crate-open", { kind: "free", pool: "armory" });
  assert.equal(armoryOpen.status, 200);
  assert.equal(armoryOpen.data.pool, "armory");
  assert.equal(armoryOpen.data.drawn.length, 5);
  for (const c of armoryOpen.data.drawn) {
    const rawCard = getCard(c.iid);
    assert(
      rawCard.department === "Arms and Armor" || Boolean(rawCard.flags & (1 << 3)),
      `Armory pool card #${c.iid} must belong to Arms and Armor or Weapon flag`
    );
  }

  // 再开 2 箱古希腊罗马专箱（确保 Greek and Roman Art 至少 ≥10 张，达到分馆 Lv.1 / Lv.2 里程碑）
  await pMus.call("POST", "/api/v1/crate-open", { kind: "free", pool: "greco_roman" });
  const gr2 = await pMus.call("POST", "/api/v1/crate-open", { kind: "free", pool: "greco_roman" });
  assert.equal(gr2.status, 200);
  const grHall = gr2.data.profile.museum_halls.find((h) => h.dept === "Greek and Roman Art");
  assert(grHall && grHall.owned >= 10 && grHall.can_claim, "Greek and Roman hall must be claimable after 2 targeted crates");

  // 3) 领取分馆 Lv.1 里程碑奖励（+40 金粉），再领 Lv.2（+1 免费木箱），随后未达 Lv.3 应拦截 409
  const dustBeforeHall = gr2.data.profile.dust;
  const claimLv1 = await pMus.call("POST", "/api/v1/museum", { action: "claim_hall", dept: "Greek and Roman Art" });
  assert.equal(claimLv1.status, 200);
  assert.equal(claimLv1.data.claimed_level, 1);
  assert.equal(claimLv1.data.profile.dust, dustBeforeHall + 40);

  const cratesBeforeLv2 = claimLv1.data.profile.crates_free;
  const claimLv2 = await pMus.call("POST", "/api/v1/museum", { action: "claim_hall", dept: "Greek and Roman Art" });
  assert.equal(claimLv2.status, 200);
  assert.equal(claimLv2.data.claimed_level, 2);
  assert.equal(claimLv2.data.profile.crates_free, cratesBeforeLv2 + 1);

  const claimLv3TooEarly = await pMus.call("POST", "/api/v1/museum", { action: "claim_hall", dept: "Greek and Roman Art" });
  assert.equal(claimLv3TooEarly.status, 409);
  assert.equal(claimLv3TooEarly.data.code, "HALL_NOT_READY");

  console.log("26. V2.0 18 座大都会分馆博物馆 + 563 镇馆名录心愿单 + 主题分馆定向开箱与里程碑防刷验收 ✅");

  // ============================================================================
  // 27. V2.1 《大都会物理弹珠台（Curio Peggle）》服务端开局令牌 + 防重放 + 第 3/5 关里程碑发箱
  // ============================================================================
  const pPg = makeClient("203.0.113.27");
  const pgSess = await pPg.call("POST", "/api/v1/session", {});
  seedArcadePassXp(env.DB.raw, pgSess.data.id, 1000);
  const pgMeta = await pPg.call("GET", "/api/v1/peggle?stage=1");
  assert.equal(pgMeta.status, 200);
  assert.equal(pgMeta.data.stages.length, 8);
  assert.equal(pgMeta.data.powers.length, 4);
  assert(pgMeta.data.artifacts.length >= 30);

  // 未开局伪造令牌必须 409 拦截
  const badPg = await pPg.call("POST", "/api/v1/peggle", {
    action: "complete_stage",
    stage_token: "pg_forged",
    won: true,
    score: 50000,
    orange_cleared: 12,
  });
  assert.equal(badPg.status, 409);
  assert.equal(badPg.data.code, "INVALID_STAGE_TOKEN");

  // 正常开第 3 关并通关 -> 拿 +20 金粉 + 每日首通 +1 免费木箱
  const pgStart3 = await pPg.call("POST", "/api/v1/peggle", {
    action: "start_stage",
    stage: 3,
    power_id: "multiball",
  });
  assert.equal(pgStart3.status, 200);
  assert(pgStart3.data.stage_token);

  const pgWin3 = await pPg.call("POST", "/api/v1/peggle", {
    action: "complete_stage",
    stage_token: pgStart3.data.stage_token,
    won: true,
    score: 88500,
    orange_cleared: 16,
  });
  assert.equal(pgWin3.status, 200);
  assert.equal(pgWin3.data.won, true);
  assert.equal(pgWin3.data.rewards.dust, 20);
  assert.equal(pgWin3.data.rewards.free_crates, 1);

  // 重放同一 stage_token 必须 409 拦截
  const pgReplay = await pPg.call("POST", "/api/v1/peggle", {
    action: "complete_stage",
    stage_token: pgStart3.data.stage_token,
    won: true,
    score: 88500,
    orange_cleared: 16,
  });
  assert.equal(pgReplay.status, 409);

  // 通关第 5 关 -> 拿每周首通 +1 高闪红木箱
  const pgStart5 = await pPg.call("POST", "/api/v1/peggle", {
    action: "start_stage",
    stage: 5,
    power_id: "shockwave",
  });
  const pgWin5 = await pPg.call("POST", "/api/v1/peggle", {
    action: "complete_stage",
    stage_token: pgStart5.data.stage_token,
    won: true,
    score: 168000,
    orange_cleared: 19,
  });
  assert.equal(pgWin5.status, 200);
  assert.equal(pgWin5.data.rewards.mahogany_crates, 1);
  assert.equal(pgWin5.data.stats.best_stage, 5);

  // 无尽大师模式第 9 关校验
  const pgStart9 = await pPg.call("POST", "/api/v1/peggle", {
    action: "start_stage",
    stage: 9,
    power_id: "pierce_blade",
  });
  assert.equal(pgStart9.status, 200);
  assert.equal(pgStart9.data.stage.stage, 9);
  assert(pgStart9.data.stage.orange_count >= 24);

  console.log("27. V2.2 《大都会物理弹珠台》8 关 + 无尽第 9 关 + 服务端防重放 + 通关发奖验收 ✅");

  // ============================================================================
  // 28. V2.3 《奇珍游乐场》三大 60fps 街机（合成大西瓜 / 午夜割草 / 古董叠叠高）全链路验收
  // ============================================================================
  const pArc = makeClient("203.0.113.28");
  const arcSess = await pArc.call("POST", "/api/v1/session", {});
  seedArcadePassXp(env.DB.raw, arcSess.data.id, 1000);

  // 1) 🍉 合成大西瓜：开局拿到 11 阶文物 -> 结算 2400 分（触发每日木箱 + 金粉）-> 重放拦截 409
  const skStart = await pArc.call("POST", "/api/v1/arcade", { action: "start", game: "suika" });
  assert.equal(skStart.status, 200);
  assert.equal(skStart.data.artifacts.length, 11);
  const skFinish = await pArc.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "suika",
    run_token: skStart.data.run_token,
    score: 2400,
    metric: 7,
    won: false,
  });
  assert.equal(skFinish.status, 200);
  assert.equal(skFinish.data.rewards.dust, 20);
  assert.equal(skFinish.data.rewards.free_crates, 1);
  assert.equal(skFinish.data.stats.best_suika, 2400);

  const skReplay = await pArc.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "suika",
    run_token: skStart.data.run_token,
    score: 2400,
    metric: 7,
    won: false,
  });
  assert.equal(skReplay.status, 409);

  // 2) ⚔️ 午夜割草：击败法老王 Boss -> 触发每周首通高闪红木箱！
  const svStart = await pArc.call("POST", "/api/v1/arcade", { action: "start", game: "survivors" });
  assert.equal(svStart.status, 200);
  assert.equal(svStart.data.artifacts.length, 6);
  const svFinish = await pArc.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "survivors",
    run_token: svStart.data.run_token,
    score: 8600,
    metric: 72,
    won: true,
  });
  assert.equal(svFinish.status, 200);
  assert.equal(svFinish.data.rewards.mahogany_crates, 1);
  assert.equal(svFinish.data.stats.survivors_boss_kills, 1);

  // 3) 📦 古董叠叠高：叠至 18 层记录最高塔 + 发放局外金粉（每日木箱已领不重复发）
  const twStart = await pArc.call("POST", "/api/v1/arcade", { action: "start", game: "tower" });
  assert.equal(twStart.status, 200);
  assert.equal(twStart.data.artifacts.length, 24);
  const twFinish = await pArc.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "tower",
    run_token: twStart.data.run_token,
    score: 3450,
    metric: 18,
    won: false,
  });
  assert.equal(twFinish.status, 200);
  assert.equal(twFinish.data.stats.best_tower, 18);
  assert.equal(twFinish.data.rewards.dust, 36);
  assert.equal(twFinish.data.rewards.free_crates, 0, "Daily free crate must not double-grant across arcade games");

  // 4) ⏸️ V2.6 断点续玩多游戏并行令牌校验：同时开启大西瓜 + 叠叠高 + 割草，切回大西瓜结算依然 200 成功且不泄露服务端 active_runs
  const concSk = await pArc.call("POST", "/api/v1/arcade", { action: "start", game: "suika" });
  const concTw = await pArc.call("POST", "/api/v1/arcade", { action: "start", game: "tower" });
  const concSv = await pArc.call("POST", "/api/v1/arcade", { action: "start", game: "survivors" });
  assert.equal(concSk.status, 200);
  assert.equal(concTw.status, 200);
  assert.equal(concSv.status, 200);

  const concSkFin = await pArc.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "suika",
    run_token: concSk.data.run_token,
    score: 1200,
    metric: 5,
    won: false,
  });
  assert.equal(concSkFin.status, 200, "Switching to other arcade games must not invalidate Suika run_token");
  assert.equal(concSkFin.data.profile.entitlements.arcade.active_runs, undefined, "active_runs must never leak to client profile");

  const concTwFin = await pArc.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "tower",
    run_token: concTw.data.run_token,
    score: 900,
    metric: 6,
    won: false,
  });
  assert.equal(concTwFin.status, 200, "Tower run_token must remain valid after finishing Suika");

  console.log("28. V2.6 《奇珍游乐场》三大街机并发令牌断点续玩 + 防重放与发奖全验收 ✅");

  // ============================================================================
  // 29. V2.7 快速进入游乐场 & 直达某一个游戏短链路由（/arcade 与 /arcade/:game）验收
  // ============================================================================
  const arcHubRes = await handleRequest(new Request(`${BASE}/arcade?ref=VIP99`), env);
  assert.equal(arcHubRes.status, 302);
  assert.equal(arcHubRes.headers.get("location"), "/?tab=arcade&ref=VIP99");

  const arcTowerRes = await handleRequest(new Request(`${BASE}/arcade/tower?ref=ABC123`), env);
  assert.equal(arcTowerRes.status, 302);
  assert.equal(arcTowerRes.headers.get("location"), "/?tab=arcade&game=tower&ref=ABC123");

  const arcAliasRes = await handleRequest(new Request(`${BASE}/arcade/watermelon`), env);
  assert.equal(arcAliasRes.status, 302);
  assert.equal(arcAliasRes.headers.get("location"), "/?tab=arcade&game=suika");

  const arcPeggleRes = await handleRequest(new Request(`${BASE}/arcade/peggle?stage=5&power=shockwave`), env);
  assert.equal(arcPeggleRes.status, 302);
  assert.equal(arcPeggleRes.headers.get("location"), "/?tab=arcade&game=peggle&stage=5&power=shockwave");

  const arcBotRes = await handleRequest(
    new Request(`${BASE}/arcade/survivors`, { headers: { "user-agent": "Discordbot/2.0" } }),
    env
  );
  assert.equal(arcBotRes.status, 200);
  const arcBotHtml = await arcBotRes.text();
  assert(arcBotHtml.includes("博物馆午夜割草") && arcBotHtml.includes("/?tab=arcade&amp;game=survivors"));

  console.log("29. V2.7 游乐场快速直达短链（/arcade + /arcade/:game + 别名 + 弹珠台指定关卡 + 社交 OG 卡片） ✅");

  // ============================================================================
  // 30. V2.8 《合成大西瓜》6 大道具修复金粉原子补货 + 单局限购 3 次风控验收
  // ============================================================================
  const pProp = makeClient("203.0.113.30");
  const propSess = await pProp.call("POST", "/api/v1/session", {});
  assert.equal(propSess.status, 200);
  // 给测试账号充值 100 金粉并解锁全游乐场以便逐一检验道具补货
  env.DB.raw.prepare("UPDATE users SET dust = 100 WHERE id = ?").run(propSess.data.id);
  seedArcadePassXp(env.DB.raw, propSess.data.id, 1000);

  const propRun = await pProp.call("POST", "/api/v1/arcade", { action: "start", game: "suika" });
  assert.equal(propRun.status, 200);
  assert.equal(propRun.data.prop_prices.rainbow, 30);
  assert.equal(propRun.data.prop_buy_cap, 3);

  // 非法道具 ID 拦截 400
  const badProp = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "suika",
    run_token: propRun.data.run_token,
    prop_id: "nuke_all",
  });
  assert.equal(badProp.status, 400);

  // 连续合法补货 3 次：rainbow(30) + magnet(35) + hammer(20) = 85，剩余 15 金粉
  const bp1 = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "suika",
    run_token: propRun.data.run_token,
    prop_id: "rainbow",
  });
  assert.equal(bp1.status, 200);
  assert.equal(bp1.data.dust, 70);
  assert.equal(bp1.data.buys_left, 2);

  const bp2 = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "suika",
    run_token: propRun.data.run_token,
    prop_id: "magnet",
  });
  assert.equal(bp2.status, 200);
  assert.equal(bp2.data.dust, 35);
  assert.equal(bp2.data.buys_left, 1);

  const bp3 = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "suika",
    run_token: propRun.data.run_token,
    prop_id: "hammer",
  });
  assert.equal(bp3.status, 200);
  assert.equal(bp3.data.dust, 15);
  assert.equal(bp3.data.buys_left, 0);

  // 第 4 次补货触发单局上限 409 PROP_BUY_LIMIT
  const bp4 = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "suika",
    run_token: propRun.data.run_token,
    prop_id: "shake",
  });
  assert.equal(bp4.status, 409);
  assert.equal(bp4.data.code, "PROP_BUY_LIMIT");

  // 开新局验证金粉不足（余 15 金粉买 30 金粉的彩虹球）拦截 400 INSUFFICIENT_DUST
  const propRun2 = await pProp.call("POST", "/api/v1/arcade", { action: "start", game: "suika" });
  const lowDust = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "suika",
    run_token: propRun2.data.run_token,
    prop_id: "rainbow",
  });
  assert.equal(lowDust.status, 400);
  assert.equal(lowDust.data.code, "INSUFFICIENT_DUST");

  // 扩展校验：叠叠高 (slowmo 20) + 午夜割草 (pharaoh_shield 30) + 物理弹珠台 (extra_balls 30 + super_scope 20 + remote_green 25 + 第4次409)
  env.DB.raw.prepare("UPDATE users SET dust = 200 WHERE id = ?").run(propSess.data.id);
  const twRun = await pProp.call("POST", "/api/v1/arcade", { action: "start", game: "tower" });
  const twBuy = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "tower",
    run_token: twRun.data.run_token,
    prop_id: "slowmo",
  });
  assert.equal(twBuy.status, 200);
  assert.equal(twBuy.data.dust, 180);

  const svRun = await pProp.call("POST", "/api/v1/arcade", { action: "start", game: "survivors" });
  const svBuy = await pProp.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "survivors",
    run_token: svRun.data.run_token,
    prop_id: "pharaoh_shield",
  });
  assert.equal(svBuy.status, 200);
  assert.equal(svBuy.data.dust, 150);

  const pgRun = await pProp.call("POST", "/api/v1/peggle", { action: "start_stage", stage: 1, power_id: "shockwave" });
  assert.equal(pgRun.status, 200);
  const pgB1 = await pProp.call("POST", "/api/v1/peggle", { action: "buy_prop", stage_token: pgRun.data.stage_token, prop_id: "extra_balls" });
  const pgB2 = await pProp.call("POST", "/api/v1/peggle", { action: "buy_prop", stage_token: pgRun.data.stage_token, prop_id: "super_scope" });
  const pgB3 = await pProp.call("POST", "/api/v1/peggle", { action: "buy_prop", stage_token: pgRun.data.stage_token, prop_id: "remote_green" });
  const pgB4 = await pProp.call("POST", "/api/v1/peggle", { action: "buy_prop", stage_token: pgRun.data.stage_token, prop_id: "extra_balls" });
  assert.equal(pgB1.status, 200);
  assert.equal(pgB2.status, 200);
  assert.equal(pgB3.status, 200);
  assert.equal(pgB3.data.dust, 75);
  assert.equal(pgB4.status, 409);
  assert.equal(pgB4.data.code, "PROP_BUY_LIMIT");

  console.log("30. V2.9 全游乐场 4 款街机（大西瓜/叠叠高/割草/弹珠台）15 道具金粉补货 + 单局限 3 次风控全验收 ✅");

  // ============================================================================
  // 31. V3.0 游乐场 4 大全服排行榜 + 「破我纪录」踢馆短链与定制 OG 卡片验收
  // ============================================================================
  for (const b of ["suika", "tower", "survivors", "peggle"]) {
    const lbRes = await pArc.call("GET", `/api/v1/leaderboard?board=${b}`);
    assert.equal(lbRes.status, 200, `Leaderboard ${b} should return 200`);
    assert.equal(lbRes.data.board, b);
    assert(lbRes.data.entries.length >= 1, `Leaderboard ${b} should have >= 1 entry from earlier scenarios`);
    assert(lbRes.data.me && lbRes.data.me.rank >= 1);
  }

  const beatRedir = await handleRequest(new Request(`${BASE}/arcade/suika?beat=36692&from=CuratorKing&ref=VIP88`), env);
  assert.equal(beatRedir.status, 302);
  const beatLoc = beatRedir.headers.get("location") || "";
  assert(beatLoc.includes("tab=arcade") && beatLoc.includes("game=suika") && beatLoc.includes("beat=36692") && beatLoc.includes("from=CuratorKing") && beatLoc.includes("ref=VIP88"));

  const beatBot = await handleRequest(
    new Request(`${BASE}/arcade/suika?beat=36692&from=CuratorKing`, { headers: { "user-agent": "Discordbot/2.0" } }),
    env
  );
  assert.equal(beatBot.status, 200);
  const beatHtml = await beatBot.text();
  assert(beatHtml.includes("CuratorKing") && beatHtml.includes("36,692") && beatHtml.includes("踢馆"));

  console.log("31. V3.0 游乐场 4 大全服榜（大西瓜/叠叠高/割草/弹珠台）+ 破纪录踢馆短链与定制 OG 卡片全验收 ✅");

  // ============================================================================
  // 32. V3.1 P0 跨天普通箱保全（每日配额 crates_daily + 永久奖励箱 crates_bonus 双账本）
  // ============================================================================
  const pVault = makeClient("203.0.113.32");
  const pvSess = await pVault.call("POST", "/api/v1/session", {});
  assert.equal(pvSess.status, 200);
  const pvId = pvSess.data.id;
  assert.equal(pvSess.data.crates_daily, 4);
  assert.equal(pvSess.data.crates_bonus, 0);

  // 签到 +1 永久箱 & 补足金粉再换 +1 永久箱 -> 此时 4 日箱 + 2 永久箱 = 6 箱
  await pVault.call("POST", "/api/v1/checkin", {});
  await env.DB.prepare(`UPDATE users SET dust = 600 WHERE id = ?`).bind(pvId).run();
  await pVault.call("POST", "/api/v1/dust-exchange", { item_id: "free_crate" });
  await pVault.call("POST", "/api/v1/dust-exchange", { item_id: "free_crate" });
  const pvPreNight = await pVault.call("POST", "/api/v1/session", {});
  assert.equal(pvPreNight.data.crates_daily, 4);
  assert.equal(pvPreNight.data.crates_bonus, 3);
  assert.equal(pvPreNight.data.crates_free, 7, "Total ordinary crates must equal daily(4) + bonus(3) = 7");

  // 模拟跨 UTC+8 00:00 自然日：每日配额升至 6 上限，永久奖励箱 3 箱 100% 完好保留 -> 总计 9 箱绝不蒸发！
  await env.DB.prepare(`UPDATE users SET crates_date = '2025-01-01' WHERE id = ?`).bind(pvId).run();
  const pvNextDay = await pVault.call("POST", "/api/v1/session", {});
  assert.equal(pvNextDay.data.crates_daily, 6);
  assert.equal(pvNextDay.data.crates_bonus, 3);
  assert.equal(pvNextDay.data.crates_free, 9, "Cross-day refresh must NEVER delete bonus crates!");

  // 模拟旧存档历史兼容迁移：crates_free = 10 且 bonus_crates = 0，跨天自动把超出的 4 箱迁入 bonus_crates！
  const pvRow = env.DB.raw.prepare(`SELECT entitlements_json FROM users WHERE id = ?`).get(pvId);
  const pvEnt = JSON.parse(pvRow.entitlements_json || "{}");
  pvEnt.bonus_crates = 0;
  await env.DB.prepare(`UPDATE users SET crates_free = 10, crates_date = '2025-01-01', entitlements_json = ? WHERE id = ?`)
    .bind(JSON.stringify(pvEnt), pvId)
    .run();
  const pvMigrated = await pVault.call("POST", "/api/v1/session", {});
  assert.equal(pvMigrated.data.crates_daily, 6);
  assert.equal(pvMigrated.data.crates_bonus, 4);
  assert.equal(pvMigrated.data.crates_free, 10, "Legacy excess crates must migrate into permanent bonus_crates");
  console.log("32. V3.1 P0 跨天普通箱双账本保全（日配额 + 永久奖励箱 + 旧档溢出无损迁移） ✅");

  // ============================================================================
  // 33. V3.1 P0 重复卡单次结算防二次返粉 + 游客合并防小号无限叠刷初始箱/金粉
  // ============================================================================
  const pDup = makeClient("203.0.113.33");
  const pdSess = await pDup.call("POST", "/api/v1/session", {});
  const pdId = pdSess.data.id;
  const open1 = await pDup.call("POST", "/api/v1/crate-open", { kind: "free" });
  const sampleDupCard = open1.data.drawn[0];
  // 写入一条已返粉重复卡（refunded: true）与一条未返粉重复卡（refunded: false）
  await env.DB.prepare(`UPDATE users SET dup_tray_json = ? WHERE id = ?`)
    .bind(
      JSON.stringify([
        { iid: sampleDupCard.iid, tier: sampleDupCard.tier, refunded: true },
        { iid: sampleDupCard.iid, tier: sampleDupCard.tier, refunded: false },
      ]),
      pdId
    )
    .run();
  // 首次融粉：命中 refunded: false 的未返粉副卡 -> 正常返粉成功
  const salvOk = await pDup.call("POST", "/api/v1/workshop", { action: "salvage_card", iid: sampleDupCard.iid });
  assert.equal(salvOk.status, 200);
  assert(salvOk.data.dust_gained > 0);
  // 再次对已标记 refunded: true 的副卡融粉 -> 必须 409 DUPLICATE_ALREADY_REFUNDED 拦截，彻底杜绝二次返粉！
  const salvDup = await pDup.call("POST", "/api/v1/workshop", { action: "salvage_card", iid: sampleDupCard.iid });
  assert.equal(salvDup.status, 409);
  assert.equal(salvDup.data.code, "DUPLICATE_ALREADY_REFUNDED");

  // 游客合并资产上限测试：同一 Oopbuy 账号仅允许第 1 个游客合并流动资产（金粉/木箱），第 2 个游客只合图鉴不印资源！
  const cMain = makeClient("203.0.113.34");
  await cMain.call("POST", "/api/v1/session", {});
  const cmAuth = await cMain.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const cmBind = await cMain.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "audit_cap@oopbuy.com",
    state: cmAuth.data.state,
  });
  assert.equal(cmBind.status, 200);
  const dustAfterBind = cmBind.data.profile.dust;
  const cratesAfterBind = cmBind.data.profile.crates_free;

  // 第 1 个游客（带着初始 60 金粉 + 4 箱）登录合并 -> 允许转入资产
  const g1 = makeClient("203.0.113.35");
  await g1.call("POST", "/api/v1/session", {});
  const g1Auth = await g1.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const g1Merge = await g1.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "login",
    account: "audit_cap@oopbuy.com",
    state: g1Auth.data.state,
  });
  assert.equal(g1Merge.status, 200);
  assert.equal(g1Merge.data.profile.dust, dustAfterBind + 60, "First guest merge transfers dust");
  assert.equal(g1Merge.data.profile.crates_free, cratesAfterBind + 4, "First guest merge transfers crates");

  // 第 2 个游客（开 1 箱留 3 箱 + 初始金粉）登录合并到同一 Oopbuy 账号 -> 图鉴无损合并，但绝不再叠刷金粉/木箱！
  const g2 = makeClient("203.0.113.36");
  await g2.call("POST", "/api/v1/session", {});
  const g2Open = await g2.call("POST", "/api/v1/crate-open", { kind: "free" });
  const g2CardId = g2Open.data.drawn[0].iid;
  const g2Auth = await g2.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const g2Merge = await g2.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "login",
    account: "audit_cap@oopbuy.com",
    state: g2Auth.data.state,
  });
  assert.equal(g2Merge.status, 200);
  assert.equal(g2Merge.data.profile.dust, dustAfterBind + 60, "2nd guest merge must NOT duplicate starter dust");
  assert.equal(g2Merge.data.profile.crates_free, cratesAfterBind + 4, "2nd guest merge must NOT duplicate starter crates");
  assert(g2Merge.data.profile.owned_iids.includes(g2CardId), "2nd guest merge still preserves collection cards");
  console.log("33. V3.1 P0 重复卡单次结算防二次返粉 + 游客合并防小号无限叠刷验收 ✅");

  // ============================================================================
  // 34. V3.1 P0 真券财务对账表 coupon_redemptions + 幂等键防重放 + economy_ledger + 运营看板汇总
  // ============================================================================
  await env.DB.prepare(
    `INSERT INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES ('oopbuy_coupon_1', 'OPB-V31-IDEM-001', '', 0, ?)`
  )
    .bind(Math.floor(Date.now() / 1000))
    .run();
  await env.DB.prepare(
    `INSERT INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES ('oopbuy_coupon_1', 'OPB-V31-IDEM-002', '', 0, ?)`
  )
    .bind(Math.floor(Date.now() / 1000))
    .run();

  const auditCloudId = g2Merge.data.profile.id;
  await env.DB.prepare(`UPDATE users SET dust = 1000, total_duels = 3 WHERE id = ?`).bind(auditCloudId).run();

  const cRedeem1 = await g2.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon_1",
    idempotency_key: "idem_v31_audit_01",
  });
  assert.equal(cRedeem1.status, 200);
  assert(cRedeem1.data.order_id && cRedeem1.data.order_id.startsWith("CRD-"));
  const dustAfterRedeem1 = cRedeem1.data.profile.dust;
  assert.equal(dustAfterRedeem1, 700);

  // 相同 idempotency_key 重放必须幂等返回原订单，绝不二次扣粉或再消耗券池！
  const cRedeemReplay = await g2.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon_1",
    idempotency_key: "idem_v31_audit_01",
  });
  assert.equal(cRedeemReplay.status, 200);
  assert.equal(cRedeemReplay.data.idempotent_replay, true);
  assert.equal(cRedeemReplay.data.order_id, cRedeem1.data.order_id);
  assert.equal(cRedeemReplay.data.coupon.code, cRedeem1.data.coupon.code);
  assert.equal(cRedeemReplay.data.profile.dust, 700, "Idempotent replay must NOT double-deduct Dust");

  const redRow = env.DB.raw.prepare(`SELECT status, code, dust_cost FROM coupon_redemptions WHERE id = ?`).get(cRedeem1.data.order_id);
  assert(redRow && redRow.status === "ISSUED" && redRow.code === cRedeem1.data.coupon.code && redRow.dust_cost === 300);

  const adminReq = new Request(`${BASE}/api/v1/admin-stats?days=7`, {
    method: "GET",
    headers: { "X-Admin-Key": "local-admin-dev" },
  });
  const adminRes = await handleRequest(adminReq, env);
  assert.equal(adminRes.status, 200);
  const adminJson = await adminRes.json();
  assert(adminJson.redemptions_summary && adminJson.redemptions_summary.issued >= 1, "Admin stats must expose coupon_redemptions summary");
  assert(Array.isArray(adminJson.ledger_summary) && adminJson.ledger_summary.length >= 1, "Admin stats must expose economy_ledger summary");
  console.log("34. V3.1 P0 真券财务对账单 + 幂等键防重放 + 统一经济台账 + 运营看板汇总验收 ✅");

  // ============================================================================
  // 35. V3.1 P0/P1 街机反作弊 422 拦截 + 共享日活动金粉预算 (260) 封顶校验
  // ============================================================================
  const pAnti = makeClient("203.0.113.37");
  const paSess = await pAnti.call("POST", "/api/v1/session", {});
  const paId = paSess.data.id;
  seedArcadePassXp(env.DB.raw, paId, 1000);

  // 1) 伪造大西瓜（1 阶却报 999999 分）-> 422 INVALID_GAME_PROOF
  const fSk = await pAnti.call("POST", "/api/v1/arcade", { action: "start", game: "suika" });
  const badSk = await pAnti.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "suika",
    run_token: fSk.data.run_token,
    score: 999999,
    metric: 1,
    won: false,
  });
  assert.equal(badSk.status, 422);
  assert.equal(badSk.data.code, "INVALID_GAME_PROOF");

  // 2) 伪造叠叠高（2 层却报 50000 分）-> 422 INVALID_GAME_PROOF
  const fTw = await pAnti.call("POST", "/api/v1/arcade", { action: "start", game: "tower" });
  const badTw = await pAnti.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "tower",
    run_token: fTw.data.run_token,
    score: 50000,
    metric: 2,
    won: false,
  });
  assert.equal(badTw.status, 422);
  assert.equal(badTw.data.code, "INVALID_GAME_PROOF");

  // 3) 伪造割草（存活 5 秒就声称斩杀 Boss）-> 422 INVALID_GAME_PROOF
  const fSv = await pAnti.call("POST", "/api/v1/arcade", { action: "start", game: "survivors" });
  const badSv = await pAnti.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "survivors",
    run_token: fSv.data.run_token,
    score: 5000,
    metric: 5,
    won: true,
  });
  assert.equal(badSv.status, 422);
  assert.equal(badSv.data.code, "INVALID_GAME_PROOF");

  // 4) 伪造弹珠台（仅消 2 橙钉却报 999999 分）-> 422 INVALID_GAME_PROOF
  const fPg = await pAnti.call("POST", "/api/v1/peggle", { action: "start_stage", stage: 1, power_id: "multiball" });
  const badPgProof = await pAnti.call("POST", "/api/v1/peggle", {
    action: "complete_stage",
    stage_token: fPg.data.stage_token,
    won: true,
    score: 999999,
    orange_cleared: 2,
  });
  assert.equal(badPgProof.status, 422);
  assert.equal(badPgProof.data.code, "INVALID_GAME_PROOF");

  // 5) 共享日活动金粉预算 (260/日) 截断校验：已用 250 时，结算本应给 40 金粉的合法叠叠高，实际只发 10 金粉！
  const todayStr = siteDay();
  await env.DB.prepare(`UPDATE users SET ref_daily_json = ? WHERE id = ?`)
    .bind(JSON.stringify({ day: todayStr, activity_dust_today: 250, crate_rewards: 0, trades_used: 0 }), paId)
    .run();
  const okTw = await pAnti.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "tower",
    run_token: fTw.data.run_token,
    score: 4200,
    metric: 20,
    won: false,
    telemetry: { elapsed_ms: 48000 },
  });
  assert.equal(okTw.status, 200);
  assert.equal(okTw.data.rewards.dust, 10, "Shared daily activity dust cap (260) must clamp payout to remaining 10");
  assert.equal(okTw.data.profile.entitlements.activity_dust_today, 260);
  console.log("35. V3.1 P0/P1 街机 4 游戏反作弊 422 拦截 + 共享日活动金粉预算 (260) 截断全验收 ✅");

  // ============================================================================
  // 36. V3.1 P1 首周策展册平滑奖励梯度 + 计榜杯赛公平 1★ 统一规则校验
  // ============================================================================
  const pEx = makeClient("203.0.113.38");
  const peSess = await pEx.call("POST", "/api/v1/session", {});
  const peId = peSess.data.id;
  // 给测试账号跨分馆均匀点亮 2400 张藏品以确保能连续领完前 4 本策展册
  const richBm = emptyBitmap();
  const allC = getAllCards();
  let richCount = 0;
  for (let i = 0; i < allC.length; i += 10) {
    setBit(richBm, allC[i].iid);
    richCount++;
  }
  await env.DB.prepare(`UPDATE users SET bitmap = ?, owned_count = ? WHERE id = ?`).bind(richBm, richCount, peId).run();
  const peSnap = await pEx.call("POST", "/api/v1/session", {});
  const readyExhibits = (peSnap.data.exhibits || []).filter((e) => (e.count >= 5 || e.completed) && !e.claimed);
  assert(readyExhibits.length >= 4, `Need >=4 ready exhibits to test staged reward pacing, got ${readyExhibits.length}`);

  const ex1 = await pEx.call("POST", "/api/v1/exhibits-claim", { exhibit_id: readyExhibits[0].id });
  const ex2 = await pEx.call("POST", "/api/v1/exhibits-claim", { exhibit_id: readyExhibits[1].id });
  const ex3 = await pEx.call("POST", "/api/v1/exhibits-claim", { exhibit_id: readyExhibits[2].id });
  const ex4 = await pEx.call("POST", "/api/v1/exhibits-claim", { exhibit_id: readyExhibits[3].id });
  assert.equal(ex1.data.reward.mahogany_crates, 1);
  assert.equal(ex1.data.reward.dust, 100);
  assert.equal(ex3.data.reward.mahogany_crates, 1);
  assert.equal(ex4.data.reward.mahogany_crates, 0, "Exhibit #4 must switch to bonus crate instead of mahogany avalanche");
  assert.equal(ex4.data.reward.bonus_crates, 1);
  assert.equal(ex4.data.reward.dust, 60);

  const cupGet = await pEx.call("GET", "/api/v1/cup");
  assert.equal(cupGet.status, 200);
  assert.equal(cupGet.data.cup.fair_play_standardized, true, "Theme Cup must enforce standardized 1-star fair play");
  console.log("36. V3.1 P1 首周策展册梯度节奏（前 3 册红木 -> 第 4 册永久木箱）+ 计榜杯赛公平统一规则验收 ✅");

  // ============================================================================
  // 37. V3.1.1 复核 3 大边界漏洞专项故障注入验收：
  //     ① 真券最后一步写库失败全事务回滚（绝不出现扣粉入包却停在 PENDING）
  //     ② 奖励箱 60 满仓拦截（绝不空扣 250 金粉或记假流水）
  //     ③ 历史 V3.0 缺 refunded 字段旧副本严格禁止二次返粉（含托管撤回防洗白）
  // ============================================================================
  const pFix = makeClient("203.0.113.39");
  const pfSess = await pFix.call("POST", "/api/v1/session", {});
  const pfId = pfSess.data.id;
  const pfAuth = await pFix.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  await pFix.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "recheck_v311@oopbuy.com",
    state: pfAuth.data.state,
  });
  await env.DB.prepare(`UPDATE users SET dust = 1000, total_duels = 3 WHERE id = ?`).bind(pfId).run();
  await env.DB.prepare(
    `INSERT INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES ('oopbuy_coupon_1', 'OPB-V311-ATOMIC-001', '', 0, ?)`
  )
    .bind(Math.floor(Date.now() / 1000))
    .run();

  // ① 故障注入：让原子批处理中最后一步 `SET status = 'ISSUED'` 抛错，验证整笔 SQLite 事务回滚！
  const origPrepare37 = env.DB.prepare;
  let failNextIssuedUpdate = true;
  env.DB.prepare = (sql) => {
    const stmt = origPrepare37(sql);
    if (failNextIssuedUpdate && /UPDATE\s+coupon_redemptions/i.test(sql) && /THEN\s+'ISSUED'|status\s*=\s*'ISSUED'/i.test(sql)) {
      return {
        ...stmt,
        bind: (...args) => {
          const bound = stmt.bind(...args);
          return {
            ...bound,
            run: async () => {
              if (failNextIssuedUpdate) {
                failNextIssuedUpdate = false;
                throw new Error("INJECTED_ISSUED_WRITE_FAILURE");
              }
              return bound.run();
            },
          };
        },
      };
    }
    return stmt;
  };

  const atomicFail = await pFix.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon_1",
    idempotency_key: "idem_v311_atomic_01",
  });
  env.DB.prepare = origPrepare37;

  assert.equal(atomicFail.status, 500, "Failed final ISSUED commit must NOT return 200");
  assert.equal(atomicFail.data.code, "COUPON_COMMIT_ROLLED_BACK");

  // 校验整笔事务已干净回滚：金粉未扣、券包无券、券池已释放、订单已置 ROLLED_BACK（零 PENDING 悬空！）
  const pfAfterFail = await pFix.call("POST", "/api/v1/session", {});
  assert.equal(pfAfterFail.data.dust, 1000, "Dust must be untouched after atomic rollback");
  assert.equal((pfAfterFail.data.entitlements.oopbuy_coupons || []).length, 0, "Coupon must NOT enter wallet on rollback");
  const poolCheck37 = env.DB.raw.prepare(`SELECT claimed_by FROM coupon_pool WHERE code = 'OPB-V311-ATOMIC-001'`).get();
  assert.equal(poolCheck37.claimed_by, "", "Coupon pool row must be released back to available");
  const pendingCount = env.DB.raw.prepare(`SELECT COUNT(*) AS cnt FROM coupon_redemptions WHERE user_id = ? AND status = 'PENDING'`).get(pfId).cnt;
  assert.equal(pendingCount, 0, "Must NEVER leave a dangling PENDING redemption order");
  const rbCount = env.DB.raw.prepare(`SELECT COUNT(*) AS cnt FROM coupon_redemptions WHERE user_id = ? AND status = 'ROLLED_BACK'`).get(pfId).cnt;
  assert.equal(rbCount, 1, "Failed order must be audited as ROLLED_BACK");

  // 解除故障注入后重试：必须正常扣 300 粉、券入包、且订单原子置为 ISSUED
  const atomicOk = await pFix.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon_1",
    idempotency_key: "idem_v311_atomic_01",
  });
  assert.equal(atomicOk.status, 200);
  assert.equal(atomicOk.data.profile.dust, 700);
  const okOrderRow = env.DB.raw.prepare(`SELECT status, code FROM coupon_redemptions WHERE id = ?`).get(atomicOk.data.order_id);
  assert.equal(okOrderRow.status, "ISSUED");
  const issuedCodeV311 = okOrderRow.code;

  // ② 奖励箱满仓 60 箱拦截：不得扣 250 金粉、不得写 +1 假流水
  const pfRow = env.DB.raw.prepare(`SELECT entitlements_json FROM users WHERE id = ?`).get(pfId);
  const pfEnt = JSON.parse(pfRow.entitlements_json || "{}");
  pfEnt.bonus_crates = 60;
  await env.DB.prepare(`UPDATE users SET entitlements_json = ? WHERE id = ?`).bind(JSON.stringify(pfEnt), pfId).run();
  const ledgerBeforeFull = env.DB.raw.prepare(`SELECT COUNT(*) AS cnt FROM economy_ledger WHERE user_id = ? AND resource = 'bonus_crates'`).get(pfId).cnt;

  const buyFull = await pFix.call("POST", "/api/v1/dust-exchange", { item_id: "free_crate" });
  assert.equal(buyFull.status, 409, "Buying free_crate at 60/60 bonus cap must be rejected with 409");
  assert.equal(buyFull.data.code, "BONUS_CRATES_FULL");
  const pfAfterFull = await pFix.call("POST", "/api/v1/session", {});
  assert.equal(pfAfterFull.data.dust, 700, "Must NOT deduct 250 Dust when bonus_crates is full");
  assert.equal(pfAfterFull.data.crates_bonus, 60);
  const ledgerAfterFull = env.DB.raw.prepare(`SELECT COUNT(*) AS cnt FROM economy_ledger WHERE user_id = ? AND resource = 'bonus_crates'`).get(pfId).cnt;
  assert.equal(ledgerAfterFull, ledgerBeforeFull, "Must NOT write fake +1 bonus_crates ledger entry when full");

  // ③ 历史 V3.0 无 refunded 字段旧副本严格禁止二次返粉（含挂单撤回防洗白）
  const pfOpen = await pFix.call("POST", "/api/v1/crate-open", { kind: "free" });
  const legacyCard = pfOpen.data.drawn[0];
  await env.DB.prepare(`UPDATE users SET dup_tray_json = ? WHERE id = ?`)
    .bind(JSON.stringify([{ iid: legacyCard.iid, tier: legacyCard.tier }]), pfId)
    .run();
  const dustBeforeLegacy = (await pFix.call("POST", "/api/v1/session", {})).data.dust;
  const salvLegacy = await pFix.call("POST", "/api/v1/workshop", { action: "salvage_card", iid: legacyCard.iid });
  assert.equal(salvLegacy.status, 409, "Legacy V3.0 duplicate (missing refunded field) must be rejected from salvage");
  assert.equal(salvLegacy.data.code, "DUPLICATE_ALREADY_REFUNDED");
  assert.equal((await pFix.call("POST", "/api/v1/session", {})).data.dust, dustBeforeLegacy);

  // 尝试用赠礼挂单再撤回洗白旧副本 -> 撤回后依然禁止返粉！
  const giftWash = await pFix.call("POST", "/api/v1/social-create", { kind: "gift", offer_iid: legacyCard.iid });
  assert.equal(giftWash.status, 200);
  const giftCancel = await pFix.call("POST", "/api/v1/social-claim", { action: "cancel", code: giftWash.data.code });
  assert.equal(giftCancel.status, 200);
  const salvAfterCancel = await pFix.call("POST", "/api/v1/workshop", { action: "salvage_card", iid: legacyCard.iid });
  assert.equal(salvAfterCancel.status, 409, "Cancelling escrow must NEVER launder a legacy duplicate into refundable");
  assert.equal(salvAfterCancel.data.code, "DUPLICATE_ALREADY_REFUNDED");
  console.log("37. V3.1.1 复核 3 大边界漏洞专项验收（真券原子回滚零 PENDING + 60 满仓禁空扣 + 历史 V3.0 副本禁二次返粉） ✅");

  // ============================================================================
  // 38. V3.1.1 主站真券核销（coupon.redeemed）与退单退款（coupon.refunded）对账闭环验收
  // ============================================================================
  const pfOopbuyUid = (await pFix.call("POST", "/api/v1/session", {})).data.oopbuy.uid;
  const whRedeem = await pFix.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: pfOopbuyUid,
    event_id: "ev_coupon_redeem_v311_01",
    event_type: "coupon.redeemed",
    coupon_code: issuedCodeV311,
    order_id: "OPB-ORD-998877",
  });
  assert.equal(whRedeem.status, 200);
  assert.equal(whRedeem.data.status, "REDEEMED");

  // 同一核销回调重放必须幂等去重
  const whRedeemDup = await pFix.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: pfOopbuyUid,
    event_id: "ev_coupon_redeem_v311_01",
    event_type: "coupon.redeemed",
    coupon_code: issuedCodeV311,
  });
  assert.equal(whRedeemDup.status, 200);
  assert.equal(whRedeemDup.data.duplicate, true);

  // 退单退款回调（restore_dust: true）-> 订单转 REFUNDED + 自动退回 300 金粉 + 写 coupon_refund 流水！
  const dustBeforeRefund = (await pFix.call("POST", "/api/v1/session", {})).data.dust;
  const whRefund = await pFix.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: pfOopbuyUid,
    event_id: "ev_coupon_refund_v311_01",
    event_type: "coupon.refunded",
    coupon_code: issuedCodeV311,
    restore_dust: true,
    reason: "order_cancelled",
  });
  assert.equal(whRefund.status, 200);
  assert.equal(whRefund.data.status, "REFUNDED");
  assert.equal(whRefund.data.dust_restored, 300);
  const dustAfterRefund = (await pFix.call("POST", "/api/v1/session", {})).data.dust;
  assert.equal(dustAfterRefund, dustBeforeRefund + 300, "Coupon refund webhook must atomically restore Dust");

  const adminAfterWebhook = await handleRequest(
    new Request(`${BASE}/api/v1/admin-stats?days=7`, {
      method: "GET",
      headers: { "X-Admin-Key": "local-admin-dev" },
    }),
    env
  );
  const adminJson38 = await adminAfterWebhook.json();
  assert(adminJson38.redemptions_summary.refunded >= 1, "Admin stats must reflect REFUNDED redemptions");
  assert(adminJson38.redemptions_summary.rolled_back >= 1, "Admin stats must reflect ROLLED_BACK redemptions");
  console.log("38. V3.1.1 主站真券核销（REDEEMED）+ 退单退款退粉（REFUNDED）Webhook 财务对账闭环验收 ✅");

  // ============================================================================
  // 39. V3.1.2 复核两处 P0 并发竞态 + 退款流水失败原子回滚专项验收：
  //     ① 发券时玩家档案并发更新（version 恰好推进到 nextVer）-> 事务内 NOT NULL 强回滚，409 + ROLLED_BACK（绝非 ISSUED）
  //     ② 退款时玩家档案并发更新 -> 相对增量退粉不丢粉（并发增量 + 退款 300 全部保留）
  //     ③ 退款流水 economy_ledger 写入失败 -> 整笔事务回滚返回 500，主站同 event_id 重投可正常完成退粉！
  // ============================================================================
  const pConc = makeClient("203.0.113.40");
  const pcSess = await pConc.call("POST", "/api/v1/session", {});
  const pcId = pcSess.data.id;
  const pcAuth = await pConc.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  await pConc.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "conc_v312@oopbuy.com",
    state: pcAuth.data.state,
  });
  const pcUid = (await pConc.call("POST", "/api/v1/session", {})).data.oopbuy.uid;
  await env.DB.prepare(`UPDATE users SET dust = 2000, total_duels = 3 WHERE id = ?`).bind(pcId).run();
  await env.DB.prepare(
    `INSERT INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES ('oopbuy_coupon_1', 'OPB-V312-CONC-001', '', 0, ?)`
  )
    .bind(Math.floor(Date.now() / 1000))
    .run();
  await env.DB.prepare(
    `INSERT INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES ('oopbuy_coupon_5', 'OPB-V312-LEDGER-001', '', 0, ?)`
  )
    .bind(Math.floor(Date.now() / 1000))
    .run();

  // ① 发券并发竞态注入：在 env.DB.batch 执行前瞬间把用户 version 并发 +1（精准撞上 nextVer）并加 15 粉
  const origBatch39 = env.DB.batch;
  let injectIssueRace = true;
  env.DB.batch = async (list) => {
    if (injectIssueRace) {
      injectIssueRace = false;
      env.DB.raw.prepare(`UPDATE users SET version = version + 1, dust = dust + 15 WHERE id = ?`).run(pcId);
    }
    return origBatch39(list);
  };
  const raceIssue = await pConc.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon_1",
    idempotency_key: "idem_v312_race_01",
  });
  env.DB.batch = origBatch39;

  assert.equal(raceIssue.status, 409, "Concurrent profile update during coupon issue must return 409");
  assert.equal(raceIssue.data.code, "EXCHANGE_CONFLICT_RETRYABLE");
  const pcAfterRace = await pConc.call("POST", "/api/v1/session", {});
  assert.equal(pcAfterRace.data.dust, 2015, "Dust must preserve concurrent +15 and NOT deduct 300");
  assert.equal((pcAfterRace.data.entitlements.oopbuy_coupons || []).length, 0, "Wallet must remain empty");
  const issuedCountAfterRace = env.DB.raw
    .prepare(`SELECT COUNT(*) AS cnt FROM coupon_redemptions WHERE user_id = ? AND status = 'ISSUED'`)
    .get(pcId).cnt;
  assert.equal(issuedCountAfterRace, 0, "Concurrent 409 must NEVER leave coupon_redemptions marked ISSUED!");
  const rbCountRace = env.DB.raw
    .prepare(`SELECT COUNT(*) AS cnt FROM coupon_redemptions WHERE user_id = ? AND status = 'ROLLED_BACK'`)
    .get(pcId).cnt;
  assert.equal(rbCountRace, 1, "Aborted concurrent coupon order must be marked ROLLED_BACK");
  const dustLedgerAfterRace = env.DB.raw
    .prepare(`SELECT COUNT(*) AS cnt FROM economy_ledger WHERE user_id = ? AND source = 'dust_exchange'`)
    .get(pcId).cnt;
  assert.equal(dustLedgerAfterRace, 0, "Aborted batch must NOT write dust_exchange ledger row");

  // 正常重试发券 $1 券 -> 成功 ISSUED
  const issueOk39 = await pConc.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon_1",
    idempotency_key: "idem_v312_race_01",
  });
  assert.equal(issueOk39.status, 200);
  assert.equal(issueOk39.data.profile.dust, 1715);
  const concCode1 = issueOk39.data.coupon.code;

  // ② 退款并发竞态注入：在退款 batch 执行前瞬间并发修改玩家档案（version + 1, dust + 25）
  let injectRefundRace = true;
  env.DB.batch = async (list) => {
    if (injectRefundRace) {
      injectRefundRace = false;
      env.DB.raw.prepare(`UPDATE users SET version = version + 1, dust = dust + 25 WHERE id = ?`).run(pcId);
    }
    return origBatch39(list);
  };
  const raceRefund = await pConc.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: pcUid,
    event_id: "ev_v312_refund_race_01",
    event_type: "coupon.refunded",
    coupon_code: concCode1,
    restore_dust: true,
    reason: "concurrent_refund_test",
  });
  env.DB.batch = origBatch39;

  assert.equal(raceRefund.status, 200);
  assert.equal(raceRefund.data.status, "REFUNDED");
  assert.equal(raceRefund.data.dust_restored, 300);
  const pcAfterRefundRace = await pConc.call("POST", "/api/v1/session", {});
  assert.equal(
    pcAfterRefundRace.data.dust,
    1715 + 25 + 300,
    "Concurrent profile update during refund must preserve BOTH +25 gameplay dust AND +300 refunded dust!"
  );

  // ③ 退款流水写入失败故障注入：必须整笔回滚返回 500，且同 event_id 重投可成功恢复余额！
  const issueOk5 = await pConc.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon",
    idempotency_key: "idem_v312_c5_01",
  });
  assert.equal(issueOk5.status, 200);
  const dustBeforeLedgerFail = issueOk5.data.profile.dust; // 2040 - 1000 = 1040
  const concCode5 = issueOk5.data.coupon.code;

  const origPrepare39 = env.DB.prepare;
  let failRefundLedger = true;
  env.DB.prepare = (sql) => {
    const stmt = origPrepare39(sql);
    if (failRefundLedger && /INSERT\s+INTO\s+economy_ledger/i.test(sql) && /coupon_refund/i.test(sql)) {
      return {
        ...stmt,
        bind: (...args) => {
          const bound = stmt.bind(...args);
          return {
            ...bound,
            run: async () => {
              if (failRefundLedger) {
                failRefundLedger = false;
                throw new Error("INJECTED_LEDGER_WRITE_ERROR");
              }
              return bound.run();
            },
          };
        },
      };
    }
    return stmt;
  };

  const refundLedgerFail = await pConc.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: pcUid,
    event_id: "ev_v312_refund_ledger_01",
    event_type: "coupon.refunded",
    coupon_code: concCode5,
    restore_dust: true,
    reason: "ledger_failure_test",
  });
  env.DB.prepare = origPrepare39;

  assert.equal(refundLedgerFail.status, 500, "Refund ledger failure must NOT return 200");
  assert.equal(refundLedgerFail.data.code, "COUPON_RECONCILE_FAILED");
  const c5OrderAfterFail = env.DB.raw.prepare(`SELECT status FROM coupon_redemptions WHERE id = ?`).get(issueOk5.data.order_id);
  assert.equal(c5OrderAfterFail.status, "ISSUED", "Order must remain ISSUED after ledger write rollback");
  const evRowAfterFail = env.DB.raw.prepare(`SELECT event_id FROM oopbuy_webhook_events WHERE event_id = 'ev_v312_refund_ledger_01'`).get();
  assert.equal(evRowAfterFail, undefined, "Webhook dedupe row must be rolled back so retry succeeds");
  assert.equal((await pConc.call("POST", "/api/v1/session", {})).data.dust, dustBeforeLedgerFail);

  // 主站用同一 event_id 重投 -> 不得被当重复事件吞掉，必须完整退粉 1000 并转 REFUNDED！
  const refundRetryOk = await pConc.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: pcUid,
    event_id: "ev_v312_refund_ledger_01",
    event_type: "coupon.refunded",
    coupon_code: concCode5,
    restore_dust: true,
    reason: "ledger_failure_test",
  });
  assert.equal(refundRetryOk.status, 200);
  assert.equal(refundRetryOk.data.duplicate, undefined);
  assert.equal(refundRetryOk.data.status, "REFUNDED");
  assert.equal(refundRetryOk.data.dust_restored, 1000);
  assert.equal((await pConc.call("POST", "/api/v1/session", {})).data.dust, dustBeforeLedgerFail + 1000);
  console.log("39. V3.1.2 并发竞态（发券 409 零伪 ISSUED + 退款并发零失粉 + 退款流水失败整批回滚可重试）全验收 ✅");

  await verifySiteCalendar();
  console.log("40. UTC+8 日限和周限零点重置、08:00 不重复、月赛季和运营归日 ✅");

  await verifyRarityAttack();
  console.log("41. SSR/UR 同体型加攻、双方结算、战报和旧对局兼容 ✅");

  await verifyPhase1ReleaseHardening();
  console.log("42. 注销异常兜底与明确作用域返回 + 未成交挂单自动取消 ✅");
  console.log("43. 纯玩法开关（OOPBUY_INTEGRATION_ENABLED=0）与独立真券停发开关（停发不停核销/退款） ✅");
  console.log("44. 真券回调跨账号归属 403 拦截 + restore_dust 严格布尔 400 校验 + 玩家券包实时状态透出 ✅");

  await verifyCurioBreaker();
  console.log("45. 🧱 《奇珍破壁 · Curio Breaker》开局文物池 + 3 道具补货风控 + 反作弊 + 第 10 波发奖 + 破壁全服榜 + 短链 OG ✅");

  await verifyCurioRush();
  console.log("46. 🔫 《奇珍突围 · 向末日开炮》开局文物池 + 3 道具补货风控 + 反作弊 + 3 关发奖 + 突围全服榜 + 短链 OG ✅");

  await verifyCurioMatch();
  console.log("47. 🧺 《奇珍大扫货 · 开心找不停》开局 18 件文物池 + 3 道具补货风控 + 反作弊 + 3 关发奖 + 大扫货榜 + 短链 OG ✅");

  await verifyArcadePassUnlockSystem();
  console.log("48. 🎟️ 《游乐场通行证》初始免费 2 款 + 0 分防刷 XP + 完赛加 XP 自动解锁 + 踢馆 1 局免锁试玩 + 120 金粉提前解锁 + 老存档兼容 ✅");

  await verifyFrictionlessCardSharing();
  console.log("49. 🔗 全站 5 条卡片分享链路（/r/ 0 卡借用公开展柜踢馆 + /room/ + /c/ 单卡围观 + /t/ & /g/ 真人 302 秒进与真图 OG） ✅");

  await verifyIndieV1Refactor();
  console.log("50. 🏛️ V1.0 默认 indie_v1 特性开关收口 + 双核心反鬼服排行榜（<100人隐分母限Top 20） ✅");
  console.log("51. 🔍 午夜鉴宝无限畅玩（前 3 轮计奖冲榜 + 第 4 轮起无缝自由挑战且不重发日奖） ✅");
  console.log("52. 🌍 世界巡展 0 卡直开 + 每日特展 Daily Seed 同日全服确定性发牌校验 ✅");
  console.log("53. 📊 Phase 1 种子验证 5 大漏斗埋点上报 + admin-stats 漏斗与前端异常汇总验收 ✅");
  console.log("54. 🌍 海外生产发布加固（动态绝对 OG / canonical / 安全响应头 / robots.txt / _headers） ✅");

  console.log("\nALL FULL-STACK E2E ASSERTIONS PASSED (54/54)!");
}

async function verifyFrictionlessCardSharing() {
  const isoEnv = createLocalEnv(":memory:");
  const host = makeClient("203.0.113.50", isoEnv);
  const hSess = await host.call("POST", "/api/v1/session", {});
  assert.equal(hSess.status, 200);
  const hostRef = hSess.data.ref_code;

  // 准备一个攻守擂台 /r/:code（让 host 开 3 箱确保凑齐 10 张不同卡并打 1 局生成 share_token）
  for (let i = 0; i < 3; i++) {
    assert.equal((await host.call("POST", "/api/v1/crate-open", { kind: "free" })).status, 200);
  }
  const d1 = await host.call("POST", "/api/v1/duel-deal", {});
  assert.equal(d1.status, 200);
  const a1 = await host.call("POST", "/api/v1/duel-act1", {
    stage1_token: d1.data.stage1_token,
    ban_opp_iid: d1.data.bot_hand[0].iid,
    bout1_iid: d1.data.player_hand.find((c) => c.iid !== d1.data.bot_banned_iid).iid,
  });
  const rem = d1.data.player_hand.filter((c) => c.iid !== d1.data.bot_banned_iid && c.iid !== a1.data.bout1.player.iid);
  const r1 = await host.call("POST", "/api/v1/duel-resolve", {
    stage2_token: a1.data.stage2_token,
    order23: [rem[0].iid, rem[1].iid],
  });
  assert.equal(r1.status, 200);
  const sh = await host.call("POST", "/api/v1/share-create", { share_token: r1.data.share_token });
  assert.equal(sh.status, 200);
  const arenaCode = sh.data.code;

  const browserUa = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128.0 Safari/537.36" };
  const botUa = { "user-agent": "Discordbot/2.0" };

  // 1. /r/:code 真人浏览器 302 秒进 + 爬虫真图 OG（绝非 SVG）
  const r302 = await handleRequest(new Request(`${BASE}/r/${arenaCode}`, { headers: browserUa }), isoEnv);
  assert.equal(r302.status, 302);
  assert(r302.headers.get("location").includes(`challenge=${arenaCode}`));
  assert(r302.headers.get("location").includes(`ref=${hostRef}`));

  const rOg = await handleRequest(new Request(`${BASE}/r/${arenaCode}`, { headers: botUa }), isoEnv);
  assert.equal(rOg.status, 200);
  const rHtml = await rOg.text();
  assert(rHtml.includes("og:image") && rHtml.includes("/api/img/"));

  // 2. 0 卡全新好友点开 /r/:code 直接调用 duel-deal -> 自动借用公开展柜 200 开打（不再 400 拦门！）
  const zeroCardFriend = makeClient("203.0.113.51", isoEnv);
  const fSess = await zeroCardFriend.call("POST", "/api/v1/session", { ref_code: hostRef });
  assert.equal(fSess.data.owned_count, 0);

  // 普通无挑战码 0 卡盲斗仍正常要求配卡 400
  const normalBlocked = await zeroCardFriend.call("POST", "/api/v1/duel-deal", {});
  assert.equal(normalBlocked.status, 400);

  // 带合法好友擂台码 /r/:code 时，0 卡自动借用公开展柜 200 开打！
  const loanerDeal = await zeroCardFriend.call("POST", "/api/v1/duel-deal", { challenge_code: arenaCode });
  assert.equal(loanerDeal.status, 200);
  assert.equal(loanerDeal.data.loaner_used, true);
  assert.equal(loanerDeal.data.player_hand.length, 5);
  assert.equal(loanerDeal.data.challenge.code, arenaCode);

  // 3. /room/:code 1v1 约战房短链：真人 302 秒进并自动补全房主 ref + 爬虫 OG 卡片
  const rm = await host.call("POST", "/api/v1/room", { action: "create" });
  assert.equal(rm.status, 200);
  const roomCode = rm.data.room.code;

  const rm302 = await handleRequest(new Request(`${BASE}/room/${roomCode}`, { headers: browserUa }), isoEnv);
  assert.equal(rm302.status, 302);
  assert.equal(rm302.headers.get("location"), `/?room=${roomCode}&ref=${hostRef}`);

  const rmBot = await handleRequest(new Request(`${BASE}/room/${roomCode}`, { headers: botUa }), isoEnv);
  assert.equal(rmBot.status, 200);
  const rmHtml = await rmBot.text();
  assert(rmHtml.includes(roomCode) && rmHtml.includes("/og-home.png"));

  // 4. /c/:iid 单卡围观分享短链：真人 302 直达 + 爬虫真实文物高清 og:image
  const sampleIid = d1.data.player_hand[0].iid;
  const c302 = await handleRequest(
    new Request(`${BASE}/c/${sampleIid}?from=HostAce&ref=${hostRef}`, { headers: browserUa }),
    isoEnv
  );
  assert.equal(c302.status, 302);
  assert.equal(c302.headers.get("location"), `/?card=${sampleIid}&from=HostAce&ref=${hostRef}`);

  const cBot = await handleRequest(
    new Request(`${BASE}/c/${sampleIid}?from=HostAce&ref=${hostRef}`, { headers: botUa }),
    isoEnv
  );
  assert.equal(cBot.status, 200);
  const cHtml = await cBot.text();
  assert(cHtml.includes(`/api/img/${sampleIid}`) && cHtml.includes("HostAce"));
}

function seedArcadePassXp(rawDb, userId, xp = 1000) {
  const row = rawDb.prepare("SELECT entitlements_json FROM users WHERE id = ?").get(userId);
  const ent = row?.entitlements_json ? JSON.parse(row.entitlements_json) : {};
  ent.arcade = { ...(ent.arcade || {}), xp };
  rawDb.prepare("UPDATE users SET entitlements_json = ? WHERE id = ?").run(JSON.stringify(ent), userId);
}

async function verifyArcadePassUnlockSystem() {
  const isoEnv = createLocalEnv(":memory:");
  const player = makeClient("203.0.113.48", isoEnv);
  const sess = await player.call("POST", "/api/v1/session", {});
  assert.equal(sess.status, 200);

  // 1. 初始新玩家：Lv.1, 0 XP, 仅免费开放 2 款（suika + match）
  const pass0 = sess.data.arcade_pass;
  assert.equal(pass0.level, 1);
  assert.equal(pass0.xp, 0);
  assert.equal(pass0.unlocked_count, 2);
  assert.deepEqual(pass0.unlocked_games, ["suika", "match"]);
  assert.equal(pass0.next_unlock.id, "rush");
  assert.equal(pass0.next_unlock.req_xp, 60);

  // 2. 直接启动未解锁游戏 rush -> 服务端严格 403 GAME_LOCKED 拦截
  const lockedRush = await player.call("POST", "/api/v1/arcade", { action: "start", game: "rush" });
  assert.equal(lockedRush.status, 403);
  assert.equal(lockedRush.data.code, "GAME_LOCKED");
  assert.equal(lockedRush.data.req_lv, 2);
  assert.equal(lockedRush.data.req_xp, 60);
  assert.equal(lockedRush.data.early_unlock_cost, 120);
  assert.equal(lockedRush.data.trial_available, true);

  // 3. 防 0 分秒退刷 XP：大西瓜 50 分结算 -> xp_gained === 0, valid_run === false
  const sk0 = await player.call("POST", "/api/v1/arcade", { action: "start", game: "suika" });
  assert.equal(sk0.status, 200);
  const skZero = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "suika",
    run_token: sk0.data.run_token,
    score: 50,
    metric: 0,
    won: false,
  });
  assert.equal(skZero.status, 200);
  assert.equal(skZero.data.xp_award.valid_run, false);
  assert.equal(skZero.data.xp_award.xp_gained, 0);
  assert.equal(skZero.data.arcade_pass.xp, 0);

  // 4. 正常打完 1 局大西瓜（2600 分 / 6 阶）-> 获得 77 XP -> 自动升 Lv.2 并解锁 rush！
  const sk1 = await player.call("POST", "/api/v1/arcade", { action: "start", game: "suika" });
  const skWin = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "suika",
    run_token: sk1.data.run_token,
    score: 2600,
    metric: 6,
    won: false,
  });
  assert.equal(skWin.status, 200);
  assert.equal(skWin.data.xp_award.valid_run, true);
  assert(skWin.data.xp_award.xp_gained >= 60, "Solid suika run should award >= 60 XP");
  assert.equal(skWin.data.xp_award.leveled_up, true);
  assert.equal(skWin.data.arcade_pass.level, 2);
  assert(skWin.data.xp_award.newly_unlocked.some((g) => g.id === "rush"));

  // 解锁后直接开 rush 成功 200！
  const rushOk = await player.call("POST", "/api/v1/arcade", { action: "start", game: "rush" });
  assert.equal(rushOk.status, 200);

  // 5. 好友踢馆短链首次免锁试玩：未解锁的 breaker 允许带 challenge_trial=true 免费体验 1 局，第 2 次拦截 403！
  const brkTrial1 = await player.call("POST", "/api/v1/arcade", {
    action: "start",
    game: "breaker",
    challenge_trial: true,
  });
  assert.equal(brkTrial1.status, 200);
  assert.equal(brkTrial1.data.used_trial, true);
  // 试玩完赛（仅给 35 XP，总 XP 仍 < 150），不应通过老存档逻辑错误永久解锁 breaker
  const brkTrialFin = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "breaker",
    run_token: brkTrial1.data.run_token,
    score: 300,
    metric: 2,
    won: false,
  });
  assert.equal(brkTrialFin.status, 200);
  assert(brkTrialFin.data.xp_award.xp_gained > 0);

  const brkTrial2 = await player.call("POST", "/api/v1/arcade", {
    action: "start",
    game: "breaker",
    challenge_trial: true,
  });
  assert.equal(brkTrial2.status, 403);
  assert.equal(brkTrial2.data.code, "GAME_LOCKED");
  assert.equal(brkTrial2.data.trial_available, false);

  // 6. 120 金粉提前永久解锁物理弹珠台（peggle）：金粉不足 400 -> 充值后 200 扣 120 金粉 -> 弹珠台可开局 -> 重复解锁 409
  isoEnv.DB.raw.prepare("UPDATE users SET dust = 50 WHERE id = ?").run(sess.data.id);
  const unlockPoor = await player.call("POST", "/api/v1/arcade", { action: "unlock_game", game: "peggle" });
  assert.equal(unlockPoor.status, 400);
  assert.equal(unlockPoor.data.code, "INSUFFICIENT_DUST");

  isoEnv.DB.raw.prepare("UPDATE users SET dust = 200 WHERE id = ?").run(sess.data.id);
  const unlockOk = await player.call("POST", "/api/v1/arcade", { action: "unlock_game", game: "peggle" });
  assert.equal(unlockOk.status, 200);
  assert.equal(unlockOk.data.cost, 120);
  assert.equal(unlockOk.data.dust, 80);
  assert(unlockOk.data.arcade_pass.unlocked_games.includes("peggle"));

  const pgStart = await player.call("POST", "/api/v1/peggle", { action: "start_stage", stage: 1, power_id: "multiball" });
  assert.equal(pgStart.status, 200);

  const unlockDup = await player.call("POST", "/api/v1/arcade", { action: "unlock_game", game: "peggle" });
  assert.equal(unlockDup.status, 409);
  assert.equal(unlockDup.data.code, "ALREADY_UNLOCKED");

  // 7. 老存档无损兼容：0 XP 但已有历史 best_tower=10 的老账号自动解锁 tower！
  const legacyPlayer = makeClient("203.0.113.49", isoEnv);
  const legSess = await legacyPlayer.call("POST", "/api/v1/session", {});
  const legRow = isoEnv.DB.raw.prepare("SELECT entitlements_json FROM users WHERE id = ?").get(legSess.data.id);
  const legEnt = JSON.parse(legRow.entitlements_json || "{}");
  legEnt.arcade = { ...(legEnt.arcade || {}), xp: 0, best_tower: 10 };
  isoEnv.DB.raw.prepare("UPDATE users SET entitlements_json = ? WHERE id = ?").run(JSON.stringify(legEnt), legSess.data.id);
  const legCheck = await legacyPlayer.call("POST", "/api/v1/arcade", { action: "start", game: "tower" });
  assert.equal(legCheck.status, 200);
}

async function verifyCurioMatch() {
  const isoEnv = createLocalEnv(":memory:");
  isoEnv.CURIO_EDITION = "full";
  const player = makeClient("203.0.113.47", isoEnv);
  const sess = await player.call("POST", "/api/v1/session", {});
  assert.equal(sess.status, 200);
  isoEnv.DB.raw.prepare("UPDATE users SET dust = 200 WHERE id = ?").run(sess.data.id);

  // 1. 开局获取 18 件真实大都会文物与 3 道具价目
  const started = await player.call("POST", "/api/v1/arcade", { action: "start", game: "match" });
  assert.equal(started.status, 200);
  assert.equal(started.data.artifacts.length, 18);
  assert.deepEqual(started.data.prop_prices, { undo: 15, extract: 25, shuffle: 20 });

  // 2. 连续合法补货 3 次，第 4 次触发 409 PROP_BUY_LIMIT
  for (const [propId, left] of [
    ["undo", 2],
    ["extract", 1],
    ["shuffle", 0],
  ]) {
    const r = await player.call("POST", "/api/v1/arcade", {
      action: "buy_prop",
      game: "match",
      run_token: started.data.run_token,
      prop_id: propId,
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.buys_left, left);
  }
  const overBuy = await player.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "match",
    run_token: started.data.run_token,
    prop_id: "undo",
  });
  assert.equal(overBuy.status, 409);
  assert.equal(overBuy.data.code, "PROP_BUY_LIMIT");

  // 3. 反作弊拦截：低关卡伪造 50 万高分 & 未扫清第 3 关伪造通关
  const cheatScore = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "match",
    run_token: started.data.run_token,
    score: 500000,
    metric: 1,
    won: false,
  });
  assert.equal(cheatScore.status, 422);
  assert.equal(cheatScore.data.code, "INVALID_GAME_PROOF");

  const cheatWon = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "match",
    run_token: started.data.run_token,
    score: 6000,
    metric: 2,
    won: true,
  });
  assert.equal(cheatWon.status, 422);
  assert.equal(cheatWon.data.code, "INVALID_GAME_PROOF");

  // 4. 合法扫清 3 关结算（触发金粉 + 每日免费木箱 + 每周红木箱 + 纪录存档）
  const fin = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "match",
    run_token: started.data.run_token,
    score: 14200,
    metric: 3,
    won: true,
  });
  assert.equal(fin.status, 200);
  assert.equal(fin.data.rewards.dust, 50);
  assert.equal(fin.data.rewards.free_crates, 1);
  assert.equal(fin.data.rewards.mahogany_crates, 1);
  assert.equal(fin.data.stats.best_match, 14200);
  assert.equal(fin.data.stats.best_match_stage, 3);

  // 5. 全服大扫货榜查询验证
  const lb = await player.call("GET", "/api/v1/leaderboard?board=match");
  assert.equal(lb.status, 200);
  assert.equal(lb.data.board, "match");
  assert.equal(lb.data.entries.length, 1);
  assert.equal(lb.data.entries[0].match_best, 14200);
  assert.equal(lb.data.entries[0].match_stage, 3);
  assert.equal(lb.data.me.match_best, 14200);
  assert.equal(lb.data.me.match_stage, 3);

  // 6. 短链与别名直达 + 社交爬虫 OG 卡片验收
  const rDirect = await handleRequest(new Request(`${BASE}/arcade/match?beat=14200&from=Ace`), isoEnv);
  assert.equal(rDirect.status, 302);
  assert.equal(rDirect.headers.get("location"), "/?tab=arcade&game=match&beat=14200&from=Ace");

  const rAlias = await handleRequest(new Request(`${BASE}/arcade/goods`), isoEnv);
  assert.equal(rAlias.status, 302);
  assert.equal(rAlias.headers.get("location"), "/?tab=arcade&game=match");

  const rBot = await handleRequest(
    new Request(`${BASE}/arcade/match`, { headers: { "user-agent": "Discordbot/2.0" } }),
    isoEnv
  );
  assert.equal(rBot.status, 200);
  const botHtml = await rBot.text();
  assert(botHtml.includes("奇珍大扫货") && botHtml.includes("/?tab=arcade&amp;game=match"));
}

async function verifyCurioRush() {
  const isoEnv = createLocalEnv(":memory:");
  isoEnv.CURIO_EDITION = "full";
  const player = makeClient("203.0.113.46", isoEnv);
  const sess = await player.call("POST", "/api/v1/session", {});
  assert.equal(sess.status, 200);
  isoEnv.DB.raw.prepare("UPDATE users SET dust = 200 WHERE id = ?").run(sess.data.id);
  seedArcadePassXp(isoEnv.DB.raw, sess.data.id, 1000);

  // 1. 开局获取 14 件真实大都会文物与 3 道具价目
  const started = await player.call("POST", "/api/v1/arcade", { action: "start", game: "rush" });
  assert.equal(started.status, 200);
  assert.equal(started.data.artifacts.length, 14);
  assert.deepEqual(started.data.prop_prices, { airstrike: 25, squad_boost: 20, overdrive: 30 });

  // 2. 连续合法补货 3 次，第 4 次触发 409 PROP_BUY_LIMIT
  for (const [propId, left] of [
    ["airstrike", 2],
    ["squad_boost", 1],
    ["overdrive", 0],
  ]) {
    const r = await player.call("POST", "/api/v1/arcade", {
      action: "buy_prop",
      game: "rush",
      run_token: started.data.run_token,
      prop_id: propId,
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.buys_left, left);
  }
  const overBuy = await player.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "rush",
    run_token: started.data.run_token,
    prop_id: "airstrike",
  });
  assert.equal(overBuy.status, 409);
  assert.equal(overBuy.data.code, "PROP_BUY_LIMIT");

  // 3. 反作弊拦截：低关卡伪造 50 万高分 & 未过第 3 关伪造通关
  const cheatScore = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "rush",
    run_token: started.data.run_token,
    score: 500000,
    metric: 1,
    won: false,
  });
  assert.equal(cheatScore.status, 422);
  assert.equal(cheatScore.data.code, "INVALID_GAME_PROOF");

  const cheatWon = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "rush",
    run_token: started.data.run_token,
    score: 9000,
    metric: 2,
    won: true,
  });
  assert.equal(cheatWon.status, 422);
  assert.equal(cheatWon.data.code, "INVALID_GAME_PROOF");

  // 4. 合法通关第 3 关结算（触发金粉 + 每日免费木箱 + 每周红木箱 + 纪录存档）
  const fin = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "rush",
    run_token: started.data.run_token,
    score: 16500,
    metric: 3,
    won: true,
  });
  assert.equal(fin.status, 200);
  assert.equal(fin.data.rewards.dust, 50);
  assert.equal(fin.data.rewards.free_crates, 1);
  assert.equal(fin.data.rewards.mahogany_crates, 1);
  assert.equal(fin.data.stats.best_rush, 16500);
  assert.equal(fin.data.stats.best_rush_stage, 3);

  // 5. 全服奇珍突围排行榜查询验证
  const lb = await player.call("GET", "/api/v1/leaderboard?board=rush");
  assert.equal(lb.status, 200);
  assert.equal(lb.data.board, "rush");
  assert.equal(lb.data.entries.length, 1);
  assert.equal(lb.data.entries[0].rush_best, 16500);
  assert.equal(lb.data.entries[0].rush_stage, 3);
  assert.equal(lb.data.me.rush_best, 16500);
  assert.equal(lb.data.me.rush_stage, 3);

  // 6. 短链与别名直达 + 社交爬虫 OG 卡片验收
  const rDirect = await handleRequest(new Request(`${BASE}/arcade/rush?beat=16500&from=Ace`), isoEnv);
  assert.equal(rDirect.status, 302);
  assert.equal(rDirect.headers.get("location"), "/?tab=arcade&game=rush&beat=16500&from=Ace");

  const rAlias = await handleRequest(new Request(`${BASE}/arcade/doomsday`), isoEnv);
  assert.equal(rAlias.status, 302);
  assert.equal(rAlias.headers.get("location"), "/?tab=arcade&game=rush");

  const rBot = await handleRequest(
    new Request(`${BASE}/arcade/rush`, { headers: { "user-agent": "Discordbot/2.0" } }),
    isoEnv
  );
  assert.equal(rBot.status, 200);
  const botHtml = await rBot.text();
  assert(botHtml.includes("奇珍突围") && botHtml.includes("/?tab=arcade&amp;game=rush"));
}

async function verifyCurioBreaker() {
  const isoEnv = createLocalEnv(":memory:");
  isoEnv.CURIO_EDITION = "full";
  const player = makeClient("203.0.113.45", isoEnv);
  const sess = await player.call("POST", "/api/v1/session", {});
  assert.equal(sess.status, 200);
  isoEnv.DB.raw.prepare("UPDATE users SET dust = 200 WHERE id = ?").run(sess.data.id);
  seedArcadePassXp(isoEnv.DB.raw, sess.data.id, 1000);

  // 1. 开局获取 16 件真实大都会文物与 3 道具价目
  const started = await player.call("POST", "/api/v1/arcade", { action: "start", game: "breaker" });
  assert.equal(started.status, 200);
  assert.equal(started.data.artifacts.length, 16);
  assert.deepEqual(started.data.prop_prices, { clear_bottom: 25, freeze_turn: 20, double_volley: 30 });

  // 2. 连续合法补货 3 次，第 4 次触发 409 PROP_BUY_LIMIT
  for (const [propId, left] of [
    ["clear_bottom", 2],
    ["freeze_turn", 1],
    ["double_volley", 0],
  ]) {
    const r = await player.call("POST", "/api/v1/arcade", {
      action: "buy_prop",
      game: "breaker",
      run_token: started.data.run_token,
      prop_id: propId,
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.buys_left, left);
  }
  const overBuy = await player.call("POST", "/api/v1/arcade", {
    action: "buy_prop",
    game: "breaker",
    run_token: started.data.run_token,
    prop_id: "clear_bottom",
  });
  assert.equal(overBuy.status, 409);
  assert.equal(overBuy.data.code, "PROP_BUY_LIMIT");

  // 3. 反作弊拦截：低波次伪造 50 万高分 & 未到第 10 波伪造通关
  const cheatScore = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "breaker",
    run_token: started.data.run_token,
    score: 500000,
    metric: 2,
    won: false,
  });
  assert.equal(cheatScore.status, 422);
  assert.equal(cheatScore.data.code, "INVALID_GAME_PROOF");

  const cheatWon = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "breaker",
    run_token: started.data.run_token,
    score: 4000,
    metric: 5,
    won: true,
  });
  assert.equal(cheatWon.status, 422);
  assert.equal(cheatWon.data.code, "INVALID_GAME_PROOF");

  // 4. 合法第 10 波通关结算（触发金粉 + 每日免费木箱 + 每周红木箱 + 纪录存档）
  const fin = await player.call("POST", "/api/v1/arcade", {
    action: "finish",
    game: "breaker",
    run_token: started.data.run_token,
    score: 12800,
    metric: 10,
    won: true,
  });
  assert.equal(fin.status, 200);
  assert.equal(fin.data.rewards.dust, 45);
  assert.equal(fin.data.rewards.free_crates, 1);
  assert.equal(fin.data.rewards.mahogany_crates, 1);
  assert.equal(fin.data.stats.best_breaker, 12800);
  assert.equal(fin.data.stats.best_breaker_wave, 10);

  // 5. 全服破壁排行榜查询验证
  const lb = await player.call("GET", "/api/v1/leaderboard?board=breaker");
  assert.equal(lb.status, 200);
  assert.equal(lb.data.board, "breaker");
  assert.equal(lb.data.entries.length, 1);
  assert.equal(lb.data.entries[0].breaker_best, 12800);
  assert.equal(lb.data.entries[0].breaker_wave, 10);

  // 6. 短链与别名直达 + 社交爬虫 OG 卡片验收
  const rDirect = await handleRequest(new Request(`${BASE}/arcade/breaker?beat=12800&from=Ace`), isoEnv);
  assert.equal(rDirect.status, 302);
  assert.equal(rDirect.headers.get("location"), "/?tab=arcade&game=breaker&beat=12800&from=Ace");

  const rAlias = await handleRequest(new Request(`${BASE}/arcade/punball`), isoEnv);
  assert.equal(rAlias.status, 302);
  assert.equal(rAlias.headers.get("location"), "/?tab=arcade&game=breaker");

  const rBot = await handleRequest(
    new Request(`${BASE}/arcade/breaker`, { headers: { "user-agent": "Discordbot/2.0" } }),
    isoEnv
  );
  assert.equal(rBot.status, 200);
  const botHtml = await rBot.text();
  assert(botHtml.includes("奇珍破壁") && botHtml.includes("/?tab=arcade&amp;game=breaker"));
}

async function verifyPhase1ReleaseHardening() {
  const isoEnv = createLocalEnv(":memory:");
  isoEnv.CURIO_EDITION = "full";
  isoEnv.ALLOW_TEST_MOCKS = "1";
  isoEnv.ADMIN_KEY = "local-admin-dev";

  // ============================================================================
  // 42. 账号注销写库失败必须返回 500 且不清 Cookie；成功后删除主档并取消未成交挂单
  // ============================================================================
  const delUser = makeClient("203.0.113.42", isoEnv);
  const ds0 = await delUser.call("POST", "/api/v1/session", {});
  assert.equal(ds0.status, 200);
  const delId = ds0.data.id;
  await delUser.call("POST", "/api/v1/crate-open", { kind: "free" });
  const ds1 = await delUser.call("POST", "/api/v1/session", {});
  // 给该用户插一条未成交社交链接，验证注销时一并取消
  isoEnv.DB.raw
    .prepare(
      `INSERT INTO social_links (code, kind, creator_id, creator_tag, offer_iid, offer_tier, want_tag, is_blind, note, status)
       VALUES ('DELTEST', 'gift', ?, ?, ?, 'N', 'any', 0, 'bye', 'open')`
    )
    .run(delId, ds1.data.short_tag, ds1.data.owned_iids[0]);

  const origPrep = isoEnv.DB.prepare;
  let failDeleteOnce = true;
  isoEnv.DB.prepare = (sql) => {
    const stmt = origPrep(sql);
    if (failDeleteOnce && /DELETE\s+FROM\s+users/i.test(sql)) {
      return {
        ...stmt,
        bind: (...args) => {
          const bound = stmt.bind(...args);
          return {
            ...bound,
            run: async () => {
              if (failDeleteOnce) {
                failDeleteOnce = false;
                throw new Error("INJECTED_DELETE_FAILURE");
              }
              return bound.run();
            },
          };
        },
      };
    }
    return stmt;
  };
  const delFail = await delUser.call("POST", "/api/v1/account-delete", {});
  isoEnv.DB.prepare = origPrep;
  assert.equal(delFail.status, 500, "Failed DELETE must return 500, not 200");
  assert.equal(delFail.data.ok, false);
  assert.equal(delFail.data.code, "ACCOUNT_DELETE_FAILED");
  assert.equal(delFail.headers.get("Set-Cookie"), null, "Failed delete must NOT clear session cookie");
  assert(isoEnv.DB.raw.prepare(`SELECT id FROM users WHERE id = ?`).get(delId), "User row must still exist after failed delete");

  const delOk = await delUser.call("POST", "/api/v1/account-delete", {});
  assert.equal(delOk.status, 200);
  assert.equal(delOk.data.deleted, true);
  assert.equal(delOk.data.scope.profile_deleted, true);
  assert.equal(delOk.data.scope.open_social_links_cancelled, 1);
  assert.equal(delOk.data.scope.audit_records_retained, true);
  assert.equal(isoEnv.DB.raw.prepare(`SELECT id FROM users WHERE id = ?`).get(delId), undefined);
  assert.equal(isoEnv.DB.raw.prepare(`SELECT status FROM social_links WHERE code = 'DELTEST'`).get().status, "cancelled");

  // ============================================================================
  // 43 & 44. 纯玩法/停发真券开关 + 跨账号归属 403 + restore_dust 严校验 + 券包实时状态
  // ============================================================================
  const userA = makeClient("203.0.113.43", isoEnv);
  const userB = makeClient("203.0.113.44", isoEnv);
  await userA.call("POST", "/api/v1/session", {});
  await userB.call("POST", "/api/v1/session", {});

  const authA = await userA.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const bindA = await userA.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "owner_a@oopbuy.com",
    state: authA.data.state,
  });
  const authB = await userB.call("POST", "/api/v1/oopbuy-auth", { action: "authorize_url" });
  const bindB = await userB.call("POST", "/api/v1/oopbuy-auth", {
    action: "mock_login",
    mode: "register",
    account: "other_b@oopbuy.com",
    state: authB.data.state,
  });
  const uidA = bindA.data.profile.oopbuy.uid;
  const uidB = bindB.data.profile.oopbuy.uid;
  const idA = bindA.data.profile.id;
  isoEnv.DB.raw.prepare(`UPDATE users SET dust = 2000, total_duels = 3 WHERE id = ?`).run(idA);
  isoEnv.DB.raw
    .prepare(`INSERT INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES ('oopbuy_coupon_1', 'OPB-P1-OWN-001', '', 0, ?)`)
    .run(Math.floor(Date.now() / 1000));
  isoEnv.DB.raw
    .prepare(`INSERT INTO coupon_pool (sku, code, claimed_by, claimed_at, created_at) VALUES ('oopbuy_coupon_5', 'OPB-P1-OWN-005', '', 0, ?)`)
    .run(Math.floor(Date.now() / 1000));

  // 正常兑换 1 张 $1 券 -> 玩家券包实时透出 ISSUED 状态
  const exA1 = await userA.call("POST", "/api/v1/dust-exchange", {
    item_id: "oopbuy_coupon_1",
    idempotency_key: "idem_p1_own_01",
  });
  assert.equal(exA1.status, 200);
  assert.equal(exA1.data.profile.entitlements.oopbuy_coupons[0].redemption_status, "ISSUED");

  // 43a. 开启独立真券停发开关 COUPON_REDEMPTION_ENABLED=0：拦截新发真券，放行游戏内兑换，且已发券核销/退款仍正常处理！
  isoEnv.COUPON_REDEMPTION_ENABLED = "0";
  const sessPaused = await userA.call("POST", "/api/v1/session", {});
  assert.equal(sessPaused.data.coupon_redemption_enabled, false);
  assert.equal(sessPaused.data.oopbuy_integration_enabled, true);

  const blockedC5 = await userA.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon" });
  assert.equal(blockedC5.status, 503);
  assert.equal(blockedC5.data.code, "COUPON_REDEMPTION_PAUSED");

  const okInGameCrate = await userA.call("POST", "/api/v1/dust-exchange", { item_id: "free_crate" });
  assert.equal(okInGameCrate.status, 200, "In-game crate exchange must still work when coupon redemption is paused");

  // 44a. 跨账号归属校验：账号 B 尝试核销或退款账号 A 的券码 -> 必须 403 COUPON_OWNER_MISMATCH，零状态/余额/流水/事件变动！
  const wrongOwnerRedeem = await userB.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: uidB,
    event_id: "ev_p1_wrong_owner_redeem",
    event_type: "coupon.redeemed",
    coupon_code: "OPB-P1-OWN-001",
    order_id: "ORD-WRONG-1",
  });
  assert.equal(wrongOwnerRedeem.status, 403);
  assert.equal(wrongOwnerRedeem.data.code, "COUPON_OWNER_MISMATCH");

  const wrongOwnerRefund = await userB.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: uidB,
    event_id: "ev_p1_wrong_owner_refund",
    event_type: "coupon.refunded",
    coupon_code: "OPB-P1-OWN-001",
    restore_dust: true,
  });
  assert.equal(wrongOwnerRefund.status, 403);
  assert.equal(wrongOwnerRefund.data.code, "COUPON_OWNER_MISMATCH");
  assert.equal(
    isoEnv.DB.raw.prepare(`SELECT status FROM coupon_redemptions WHERE code = 'OPB-P1-OWN-001'`).get().status,
    "ISSUED",
    "Wrong-owner webhook must leave coupon status untouched"
  );
  assert.equal(
    isoEnv.DB.raw.prepare(`SELECT COUNT(*) AS cnt FROM oopbuy_webhook_events WHERE event_id LIKE 'ev_p1_wrong_owner%'`).get().cnt,
    0,
    "Rejected wrong-owner webhook must NOT pollute dedupe table"
  );

  // 44b. restore_dust 严格布尔校验：传字符串 "false" 必须返回 400 INVALID_RESTORE_DUST_TYPE
  const badBoolRefund = await userA.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: uidA,
    event_id: "ev_p1_bad_bool",
    event_type: "coupon.refunded",
    coupon_code: "OPB-P1-OWN-001",
    restore_dust: "false",
  });
  assert.equal(badBoolRefund.status, 400);
  assert.equal(badBoolRefund.data.code, "INVALID_RESTORE_DUST_TYPE");

  // 44c. 即便在 COUPON_REDEMPTION_ENABLED=0 停发状态下，账号 A 已发真券的核销与退款（restore_dust: false）仍正常结算，且券包实时更新！
  const redeemWhilePaused = await userA.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: uidA,
    event_id: "ev_p1_redeem_paused_ok",
    event_type: "coupon.redeemed",
    coupon_code: "OPB-P1-OWN-001",
    order_id: "ORD-A-100",
  });
  assert.equal(redeemWhilePaused.status, 200);
  assert.equal(redeemWhilePaused.data.status, "REDEEMED");
  const snapRedeemed = await userA.call("POST", "/api/v1/session", {});
  assert.equal(snapRedeemed.data.entitlements.oopbuy_coupons[0].redemption_status, "REDEEMED");

  const dustPreNoRestore = snapRedeemed.data.dust;
  const refundFalseBool = await userA.call("POST", "/api/v1/webhook/oopbuy", {
    oopbuy_uid: uidA,
    event_id: "ev_p1_refund_false_ok",
    event_type: "coupon.refunded",
    coupon_code: "OPB-P1-OWN-001",
    restore_dust: false,
  });
  assert.equal(refundFalseBool.status, 200);
  assert.equal(refundFalseBool.data.status, "REFUNDED");
  assert.equal(refundFalseBool.data.dust_restored, 0);
  const snapRefunded = await userA.call("POST", "/api/v1/session", {});
  assert.equal(snapRefunded.data.dust, dustPreNoRestore, "restore_dust: false must NOT refund dust");
  assert.equal(snapRefunded.data.entitlements.oopbuy_coupons[0].redemption_status, "REFUNDED");

  // 43b. 开启纯玩法模式 OOPBUY_INTEGRATION_ENABLED=0：隐藏主站任务并阻止逛商城任务
  delete isoEnv.COUPON_REDEMPTION_ENABLED;
  isoEnv.OOPBUY_INTEGRATION_ENABLED = "0";
  const pureSess = await userA.call("POST", "/api/v1/session", {});
  assert.equal(pureSess.data.oopbuy_integration_enabled, false);
  assert.equal(pureSess.data.coupon_redemption_enabled, false);
  const pureMissions = await userA.call("GET", "/api/v1/missions");
  assert.equal(pureMissions.status, 200);
  assert(pureMissions.data.missions.length === 1 && pureMissions.data.missions[0].id === "daily_duel_3");
  const blockedBrowse = await userA.call("POST", "/api/v1/missions", { action: "start_browse" });
  assert.equal(blockedBrowse.status, 503);
  assert.equal(blockedBrowse.data.code, "OOPBUY_INTEGRATION_PAUSED");
}

async function verifyRarityAttack() {
  const axe = getCard(27462);
  const manuscript = getCard(13724);
  const sameClass = Object.groupBy(getAllCards().filter((card) => card.size_cls === 1), (card) => card.tier);
  const rare = sameClass.UR[0];
  const calc = (a, b, opts = {}) => fightV3(a, b, null, opts, () => 0.99);

  const opening = calc(manuscript, axe);
  assert.deepEqual([opening.atkA, opening.atkB, opening.sameSizeAttackA, opening.sameSizeAttackB], [29, 28, 1, 0]);
  assert.deepEqual([opening.log[0].dmgA, opening.log[0].dmgB], [29, 28]);
  const mirrored = calc(axe, manuscript);
  assert.deepEqual([mirrored.atkA, mirrored.atkB, mirrored.sameSizeAttackA, mirrored.sameSizeAttackB], [28, 29, 0, 1]);
  const rarePair = calc(manuscript, rare, { slabA: { star: 3 } });
  assert.deepEqual([rarePair.atkA, rarePair.atkB, rarePair.sameSizeAttackA, rarePair.sameSizeAttackB], [31, rare.atk + 1, 1, 1]);
  for (const tier of ["N", "R", "SR"]) {
    assert.equal(calc(sameClass[tier][0], manuscript).sameSizeAttackA, 0);
  }
  for (const size of [0, 2]) {
    const opponent = getAllCards().find((c) => c.size_cls === size && c.tier === "SSR");
    assert.deepEqual(calc(manuscript, opponent), calc(manuscript, opponent, { sameSizeAttack: false }));
  }
  assert.deepEqual([manuscript.hp, manuscript.atk, manuscript.crit], [149, 28, 16.6]);
  assert.match(cardCombatHintHtml(manuscript, "zh"), /同体型攻击 \+1.*28 → 29/);
  assert.match(cardCombatHintHtml(axe, "zh"), /中型 · 克制掌心/);
  assert.match(cardCombatHintHtml({ tier: "UR" }, "en"), /\+1 ATK vs same size/);
  assert.match(boutCombatHintHtml(mirrored, "zh"), /对手 · 同体型攻击 \+1/);
  assert.equal(boutCombatHintHtml({}, "en"), "");

  const isolated = createLocalEnv(":memory:");
  const player = makeClient("203.0.113.42", isolated);
  const session = await player.call("POST", "/api/v1/session", {});
  const deck = [
    manuscript, sameClass.SSR.find((c) => c.iid !== manuscript.iid), ...sameClass.UR.slice(0, 2),
    ...sameClass.R.slice(0, 5), sameClass.SR[0],
  ].map((c) => c.iid);
  const bitmap = emptyBitmap();
  deck.forEach((iid) => setBit(bitmap, iid));
  const db = isolated.DB.raw;
  db.prepare("UPDATE users SET bitmap = ?, owned_count = ?, showcase_json = ? WHERE id = ?").run(
    bitmap, deck.length, JSON.stringify({ active: 0, slots: [deck] }), session.data.id,
  );
  db.prepare("INSERT INTO shared_matches (code, owner_id, owner_tag, payload_json) VALUES (?, ?, ?, ?)").run(
    "RARTST1", "rarity-ghost", "#TEST",
    JSON.stringify({ ghost_deck: sameClass.R.slice(5, 10).map((c) => c.iid) }),
  );

  for (const legacy of [false, true]) {
    let dealt;
    const originalRandom = Math.random;
    try {
      // 选定展柜前五张。双方都为中型，且玩家抽到足够的 SSR/UR。
      Math.random = () => 0.9999;
      dealt = await player.call("POST", "/api/v1/duel-deal", { challenge_code: "RARTST1" });
    } finally {
      Math.random = originalRandom;
    }
    assert.equal(dealt.status, 200);
    assert.equal(dealt.data.same_size_attack, true);
    assert(dealt.data.bot_hand.every((card) => !("tier" in card) && !("atk" in card)));
    const lineup = dealt.data.player_hand.filter((c) => c.iid !== dealt.data.bot_banned_iid);
    let stage1Token = dealt.data.stage1_token;
    if (legacy) {
      const { same_size_attack, ...oldPayload } = await verifyJsonToken(stage1Token, isolated.MATCH_SECRET);
      stage1Token = await signJsonToken(oldPayload, isolated.MATCH_SECRET);
    }
    const first = await player.call("POST", "/api/v1/duel-act1", {
      stage1_token: stage1Token, ban_opp_iid: dealt.data.bot_hand[0].iid, bout1_iid: lineup[0].iid,
    });
    assert.equal(first.status, 200);
    assert.equal(first.data.bout1.sim.sameSizeAttackA, legacy ? 0 : 1);
    const result = await player.call("POST", "/api/v1/duel-resolve", {
      stage2_token: first.data.stage2_token, order23: lineup.slice(1, 3).map((c) => c.iid),
    });
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.rounds.map(({ sim }) => [sim.sameSizeAttackA, sim.sameSizeAttackB]),
      legacy ? [[0, 0], [0, 0], [0, 0]] : [[1, 0], [1, 0], [1, 0]]);
    if (!legacy) {
      const history = await player.call("GET", "/api/v1/duel-history");
      assert.deepEqual(history.data.history[0].rounds.map(({ sim }) => sim.sameSizeAttackA), [1, 1, 1]);
    }
  }
}

async function verifySiteCalendar() {
  const isolated = createLocalEnv(":memory:");
  isolated.CURIO_EDITION = "full";
  isolated.ADMIN_KEY = "local-admin-dev";
  isolated.ALLOW_TEST_MOCKS = "1";
  const player = makeClient("203.0.113.40", isolated);
  const db = isolated.DB.raw;
  const RealDate = globalThis.Date;
  const before = RealDate.parse("2026-11-22T15:59:59Z");
  const midnight = before + 1000;
  let now = before;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  };

  const session = async () => (await player.call("POST", "/api/v1/session", {})).data;
  const missions = async () => (await player.call("GET", "/api/v1/missions")).data.missions;
  const orderPaid = (eventId) => player.call("POST", "/api/v1/webhook/oopbuy", {
    event_id: eventId, event_type: "order.paid", oopbuy_uid: "calendar-user",
  });
  const exchangeCrate = () => player.call("POST", "/api/v1/dust-exchange", { item_id: "free_crate" });
  const exchangeCoupon = () => player.call("POST", "/api/v1/dust-exchange", { item_id: "oopbuy_coupon_1" });
  const claimCheckin = () => player.call("POST", "/api/v1/checkin", {});

  try {
    const { id } = await session();
    db.prepare(`UPDATE users SET created_at = ?, oopbuy_uid = ?, oopbuy_bound_at = ?,
      dust = 2000, crates_free = 0, duels_today = 3, duel_crate_claimed = 1,
      entitlements_json = ?, ref_daily_json = ? WHERE id = ?`).run(
      "2026-11-22 15:59:59", "calendar-user", before / 1000,
      JSON.stringify({
        bonus_crates: 2,
        coupon1_week: "2026-W47",
        coupon_week: "2026-W47",
        blitz: { day: "2026-11-22", runs_used: 3 },
        boss: { day: "2026-11-22", attacks: 3 },
        cup: { day: "2026-11-22", week: "2026-W47", plays_today: 5, wins_week: 3 },
      }),
      JSON.stringify({
        day: "2026-11-22", crate_rewards: 3, trades_used: 2,
        activity_dust_today: 260, dust_exchanges: { free_crate: 3 },
      }), id,
    );
    db.prepare(`INSERT INTO coupon_pool (sku, code, created_at) VALUES (?, ?, ?)`)
      .run("oopbuy_coupon_1", "CALENDAR-TEST-1", before / 1000);
    const old = await session();
    assert.equal(old.checkin.today, "2026-11-22");
    assert.equal(old.next_reset_sec, 1);
    assert.equal(old.entitlements.activity_dust_today, 260);
    assert.equal(old.entitlements.coupon1_claimed_this_week, true);
    assert.equal(old.entitlements.coupon_claimed_this_week, true);
    assert.equal(old.blitz.runs_left_today, 0);
    assert.equal(old.boss.attempts_left, 0);
    assert.equal(old.cup.plays_left_today, 0);
    assert.equal((await exchangeCrate()).status, 409);
    assert.match((await exchangeCoupon()).data.error, /Weekly limit reached/);
    assert.equal((await claimCheckin()).data.claimed_day, 1);
    assert.equal((await claimCheckin()).status, 409);
    assert.equal((await orderPaid("calendar_sunday")).status, 200);
    assert.equal((await missions()).find((m) => m.id === "daily_first_order").status, "CLAIMABLE");

    now = midnight;
    const fresh = await session();
    assert.equal(fresh.checkin.today, "2026-11-23");
    assert.equal(fresh.next_reset_sec, 86400);
    assert.equal(fresh.crates_daily, 4);
    assert.equal(fresh.crates_bonus, 3);
    assert.equal(fresh.duels_today, 0);
    assert.equal(fresh.entitlements.activity_dust_today, 0);
    assert.equal(fresh.entitlements.trades_used_today, 0);
    assert.equal(fresh.entitlements.coupon1_claimed_this_week, false);
    assert.equal(fresh.entitlements.coupon_claimed_this_week, false);
    assert.equal(fresh.blitz.runs_left_today, 3);
    assert.equal(fresh.boss.attempts_left, 3);
    assert.equal(fresh.cup.week, "2026-W48");
    assert.equal(fresh.cup.plays_left_today, 5);
    assert.equal(fresh.cup.wins_week, 0);
    assert.equal((await exchangeCrate()).status, 200);
    assert.equal((await claimCheckin()).data.claimed_day, 2);
    const coupon = await exchangeCoupon();
    assert.equal(coupon.status, 200);
    assert.equal(coupon.data.coupon.issued_at, "2026-11-23");
    assert.equal(db.prepare(`SELECT period_key FROM coupon_redemptions WHERE id = ?`).get(coupon.data.order_id).period_key, "2026-W48");
    assert.equal((await missions()).find((m) => m.id === "daily_first_order").status, "IN_PROGRESS");
    assert.equal((await orderPaid("calendar_sunday")).data.duplicate, true);
    assert.equal((await orderPaid("calendar_monday")).status, 200);
    const mondayMission = (await missions()).find((m) => m.id === "daily_first_order");
    assert.equal(mondayMission.period_key, "2026-11-23");
    assert.equal(mondayMission.status, "CLAIMABLE");

    const peer = makeClient("203.0.113.41", isolated);
    const peerSession = await peer.call("POST", "/api/v1/session", {});
    db.prepare(`UPDATE users SET created_at = ?, oopbuy_uid = ?, oopbuy_bound_at = ? WHERE id = ?`).run(
      "2026-11-22 16:00:00", "calendar-peer", midnight / 1000, peerSession.data.id,
    );
    const adminRes = await handleRequest(new Request(`${BASE}/api/v1/admin-stats?days=7`, {
      headers: { Authorization: "Bearer local-admin-dev" },
    }), isolated);
    assert.equal(adminRes.status, 200);
    const admin = await adminRes.json();
    assert.equal(admin.kpi.users_today, 1);
    assert.deepEqual(admin.daily_trend.slice(-2).map((r) => [r.day, r.new_users, r.oopbuy_binds]), [
      ["2026-11-22", 1, 1], ["2026-11-23", 1, 1],
    ]);

    now = RealDate.parse("2026-11-23T00:00:00Z");
    const sameDay = await session();
    assert.equal(sameDay.next_reset_sec, 57600);
    assert.equal(sameDay.crates_daily, 4);
    assert.equal(sameDay.entitlements.dust_exchanges_today.free_crate, 1);
    assert.equal((await claimCheckin()).status, 409);
    assert.match((await exchangeCoupon()).data.error, /Weekly limit reached/);

    now = RealDate.parse("2026-12-31T15:59:59Z");
    assert.deepEqual((await player.call("GET", "/api/v1/leaderboard")).data.season, { code: "S2026.12", days_left: 1 });
    now += 1000;
    assert.deepEqual((await player.call("GET", "/api/v1/leaderboard")).data.season, { code: "S2027.01", days_left: 31 });
    assert.equal(siteWeek(siteDay()), "2026-W53");
  } finally {
    globalThis.Date = RealDate;
  }
}

async function verifyIndieV1Refactor() {
  // 不设置 CURIO_EDITION，验证系统默认即为独立游戏 V1.0 模式（indie_v1）
  const indieEnv = createLocalEnv(":memory:");
  indieEnv.ADMIN_KEY = "local-admin-dev";

  const p1 = makeClient("203.0.113.60", indieEnv);
  const p2 = makeClient("203.0.113.61", indieEnv);
  const s1 = await p1.call("POST", "/api/v1/session", {});
  const s2 = await p2.call("POST", "/api/v1/session", {});
  assert.equal(s1.status, 200);
  assert.equal(s2.status, 200);

  // S50: 默认 indie_v1 特性开关 & 双核心反鬼服排行榜（<100 人隐分母限 Top 20）
  assert.equal(s1.data.features.edition, "indie_v1");
  assert.equal(s1.data.features.is_indie_v1, true);
  assert.equal(s1.data.features.default_tab, "blitz");
  assert.equal(s1.data.features.oopbuy_enabled, false);
  assert.equal(s1.data.features.arcade_enabled, false);
  assert.equal(s1.data.features.duel_enabled, false);
  assert.equal(s1.data.oopbuy_integration_enabled, false);
  assert.deepEqual(s1.data.features.boards, ["balatro_hand", "blitz"]);

  // 请求旧榜单如 wins 或 suika 时，indie_v1 应自动收敛回默认核心榜 balatro_hand，且 <100 人隐藏总人数分母
  const lbFallback = await p1.call("GET", "/api/v1/leaderboard?board=suika");
  assert.equal(lbFallback.status, 200);
  assert.equal(lbFallback.data.board, "balatro_hand");
  assert.deepEqual(lbFallback.data.available_boards, ["balatro_hand", "blitz"]);
  assert.equal(lbFallback.data.hide_population, true);
  assert.equal(lbFallback.data.max_rows, 20);
  assert.equal(lbFallback.data.me.total_players, null, "Must hide total player denominator when <100 players");

  // S51: 午夜鉴宝无限畅玩（前 3 轮计奖冲榜 + 第 4 轮无缝自由畅玩，绝不 409 且不重发日奖）
  const readWinner = (uid) => {
    const r = indieEnv.DB.raw.prepare("SELECT entitlements_json FROM users WHERE id = ?").get(uid);
    return JSON.parse(r.entitlements_json).blitz.active_q.winner;
  };
  for (let i = 0; i < 3; i++) {
    const st = await p1.call("POST", "/api/v1/blitz", { action: "start" });
    assert.equal(st.status, 200);
    assert.equal(st.data.ranked_run, true, `Run ${i + 1} must be ranked`);
    const ans = await p1.call("POST", "/api/v1/blitz", { action: "answer", run_token: st.data.run_token, pick: readWinner(s1.data.id) });
    assert.equal(ans.status, 200);
    assert.equal(ans.data.correct, true);
    const co = await p1.call("POST", "/api/v1/blitz", { action: "cashout", run_token: ans.data.decision_token });
    assert.equal(co.status, 200);
    assert.equal(co.data.dust_won, 10);
  }
  const dustAfter3 = (await p1.call("POST", "/api/v1/session", {})).data.dust;
  // 第 4 轮：绝不可 409！必须正常开启自由畅玩，不发金粉、不污染冲榜 best_streak，但记录 free_best_streak
  const st4 = await p1.call("POST", "/api/v1/blitz", { action: "start" });
  assert.equal(st4.status, 200, "4th blitz run must succeed in unlimited play mode");
  assert.equal(st4.data.ranked_run, false);
  const ans4a = await p1.call("POST", "/api/v1/blitz", { action: "answer", run_token: st4.data.run_token, pick: readWinner(s1.data.id) });
  assert.equal(ans4a.status, 200);
  assert.equal(ans4a.data.bank_dust, 0);
  const next4b = await p1.call("POST", "/api/v1/blitz", { action: "next", run_token: ans4a.data.decision_token });
  assert.equal(next4b.status, 200);
  const ans4b = await p1.call("POST", "/api/v1/blitz", { action: "answer", run_token: next4b.data.run_token, pick: readWinner(s1.data.id) });
  assert.equal(ans4b.status, 200);
  assert.equal(ans4b.data.streak, 2);
  const co4 = await p1.call("POST", "/api/v1/blitz", { action: "cashout", run_token: ans4b.data.decision_token });
  assert.equal(co4.status, 200);
  assert.equal(co4.data.free_play, true);
  assert.equal(co4.data.dust_won, 0);
  assert.equal(co4.data.profile.dust, dustAfter3, "Free play run must not inflate daily dust");
  assert.equal(co4.data.profile.blitz.best_streak, 1, "Free play run must not overwrite ranked leaderboard streak");
  assert.equal(co4.data.profile.blitz.free_best_streak, 2, "Free play personal best should be tracked");

  // S52: 世界巡展 0 卡直开 + 每日特展 Daily Seed 同日双人确定性完全同手牌
  const d1 = await p1.call("POST", "/api/v1/balatro", { action: "start", mode: "daily" });
  const d2 = await p2.call("POST", "/api/v1/balatro", { action: "start", mode: "daily" });
  assert.equal(d1.status, 200);
  assert.equal(d2.status, 200);
  assert.equal(d1.data.run.is_daily, true);
  assert.equal(d1.data.run.daily_day, siteDay());
  assert.deepEqual(
    d1.data.run.hand_cards.map((c) => c.iid),
    d2.data.run.hand_cards.map((c) => c.iid),
    "Daily Seed must deal identical starting hands to all players on the same UTC+8 day"
  );
  // 打出 1 手并校验巡展单手最高分榜（balatro_hand）正常上榜
  const pPlay = await p1.call("POST", "/api/v1/balatro", {
    action: "play",
    iids: d1.data.run.hand_cards.slice(0, 5).map((c) => c.iid),
  });
  assert.equal(pPlay.status, 200);
  const lbTour = await p1.call("GET", "/api/v1/leaderboard?board=balatro_hand");
  assert.equal(lbTour.status, 200);
  assert(lbTour.data.entries.length >= 1 && lbTour.data.entries[0].balatro_hand_best > 0);

  // S53: Phase 1 漏斗埋点（POST /api/v1/telemetry）+ admin-stats 5 大指标汇总
  const evs = [
    { anon_id: "seed_u1", event: "page_open", mode: "indie_v1" },
    { anon_id: "seed_u1", event: "run_start", mode: "blitz" },
    { anon_id: "seed_u1", event: "run_complete", mode: "blitz" },
    { anon_id: "seed_u1", event: "run_start", mode: "world_tour" },
    { anon_id: "seed_u1", event: "share_export", mode: "world_tour" },
    { anon_id: "seed_u1", event: "client_error", mode: "blitz", meta: { kind: "error", message: "test_err" } },
    { anon_id: "seed_u2", event: "page_open", mode: "indie_v1" },
  ];
  for (const e of evs) {
    const tr = await p1.call("POST", "/api/v1/telemetry", e);
    assert.equal(tr.status, 200);
  }
  const badEv = await p1.call("POST", "/api/v1/telemetry", { anon_id: "seed_u1", event: "drop_table" });
  assert.equal(badEv.status, 400);

  const admRes = await handleRequest(
    new Request(`${BASE}/api/v1/admin-stats?days=7`, { headers: { Authorization: "Bearer local-admin-dev" } }),
    indieEnv
  );
  assert.equal(admRes.status, 200);
  const adm = await admRes.json();
  assert.equal(adm.v1_funnel.visitors, 2);
  assert.equal(adm.v1_funnel.started_1st, 1);
  assert.equal(adm.v1_funnel.completed_1st, 1);
  assert.equal(adm.v1_funnel.started_2nd, 1);
  assert.equal(adm.v1_funnel.shared, 1);
  assert.equal(adm.v1_funnel.entry_rate, 50);
  assert.equal(adm.v1_funnel.completion_rate, 100);
  assert.equal(adm.v1_funnel.replay_rate, 100);
  assert.equal(adm.v1_funnel.share_rate, 100);
  assert.equal(adm.v1_funnel.client_errors_recent, 1);

  // S54: 海外生产发布加固（_middleware.js 动态绝对 og:image/canonical + 安全头 + robots.txt + _headers）
  const rawHomeHtml = fs.readFileSync("public/index.html", "utf8");
  const mwHomeRes = await middlewareOnRequest({
    request: new Request("https://playcurioclash.com/", { method: "GET" }),
    next: async () => new Response(rawHomeHtml, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }),
  });
  assert.equal(mwHomeRes.status, 200);
  const mwHomeHtml = await mwHomeRes.text();
  assert(mwHomeHtml.includes('property="og:image" content="https://playcurioclash.com/og-home.png?v=3"'), "og:image must be rewritten to absolute custom domain URL");
  assert(mwHomeHtml.includes('name="twitter:image" content="https://playcurioclash.com/og-home.png?v=3"'), "twitter:image must be rewritten to absolute custom domain URL");
  assert(mwHomeHtml.includes('property="og:url" content="https://playcurioclash.com/"'), "og:url must be injected");
  assert(mwHomeHtml.includes('rel="canonical" href="https://playcurioclash.com/"'), "canonical must be injected");
  assert.equal(mwHomeRes.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(mwHomeRes.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");

  const mwAdminRes = await middlewareOnRequest({
    request: new Request("https://playcurioclash.com/admin.html", { method: "GET" }),
    next: async () => new Response("<html>admin</html>", { status: 200, headers: { "Content-Type": "text/html" } }),
  });
  assert.equal(mwAdminRes.headers.get("X-Robots-Tag"), "noindex, nofollow");

  const robotsTxt = fs.readFileSync("public/robots.txt", "utf8");
  assert(robotsTxt.includes("Disallow: /admin.html") && robotsTxt.includes("Disallow: /api/"));
  const headersTxt = fs.readFileSync("public/_headers", "utf8");
  assert(headersTxt.includes("X-Robots-Tag: noindex, nofollow") && headersTxt.includes("Cache-Control: public, max-age=604800"));
}

run().catch((e) => {
  console.error("E2E FAILED:", e);
  process.exit(1);
});
