// 程序化街机音效合成器（零外部 MP3 依赖，使用原生 Web Audio API 合成撞击 / 暴击 / 闪避 / 碎瓷 KO / 胜利号角）

let audioCtx = null;
let sfxEnabled = localStorage.getItem("cc_sfx") !== "0";

export function isSfxEnabled() {
  return sfxEnabled;
}

export function toggleSfx() {
  sfxEnabled = !sfxEnabled;
  localStorage.setItem("cc_sfx", sfxEnabled ? "1" : "0");
  return sfxEnabled;
}

function getCtx() {
  if (!sfxEnabled) return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

export function playHit(isCrit = false) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isCrit ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(isCrit ? 340 : 170, now);
    osc.frequency.exponentialRampToValueAtTime(isCrit ? 52 : 42, now + (isCrit ? 0.16 : 0.1));
    gain.gain.setValueAtTime(isCrit ? 0.18 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isCrit ? 0.17 : 0.11));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isCrit ? 0.18 : 0.12));

    if (isCrit) {
      // 叠加清脆金属暴击高频泛音
      const hi = ctx.createOscillator();
      const hg = ctx.createGain();
      hi.type = "sine";
      hi.frequency.setValueAtTime(1180, now);
      hi.frequency.exponentialRampToValueAtTime(520, now + 0.12);
      hg.gain.setValueAtTime(0.1, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      hi.connect(hg);
      hg.connect(ctx.destination);
      hi.start(now);
      hi.stop(now + 0.14);
    }
  } catch {}
}

export function playDodge() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.08);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  } catch {}
}

export function playTactic() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.09, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.19);
    });
  } catch {}
}

export function playKO() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // 白噪声碎裂冲击
    const len = Math.floor(ctx.sampleRate * 0.22);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);

    // 低频重锤落锤
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.26);
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.28);
  } catch {}
}

export function playVictory(won) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = won ? [523.25, 659.25, 783.99, 1046.5] : [349.23, 311.13, 261.63];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = won ? "triangle" : "sawtooth";
      const t0 = now + idx * 0.09;
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(won ? 0.1 : 0.07, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
  } catch {}
}

// ===== 撬木箱专属音效（撬棍金属撬动 / 木盖爆裂 / 卡牌翻转 / SSR·UR 传说天籁） =====
export function playCratePry() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // 木板嘎吱撬裂噪声
    const len = Math.floor(ctx.sampleRate * 0.18);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35)) * (i % 190 < 95 ? 1 : 0.35);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(680, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.16, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);

    // 撬棍敲击闷响
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.12);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  } catch {}
}

export function playCrateBurst(peakTierIdx = 2) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // 爆箱低音冲击
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.28);
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.32);

    // 光柱透出和弦（稀有度越高和声越辉煌）
    const chord = peakTierIdx >= 4
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
      : peakTierIdx >= 3
        ? [440, 554.37, 659.25, 880]
        : [392, 493.88, 587.33];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.085, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  } catch {}
}

export function playCardFlip(tierIdx = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const baseFreq = [360, 440, 554, 698, 880][Math.min(4, Math.max(0, tierIdx))] || 440;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = tierIdx >= 3 ? "triangle" : "sine";
    osc.frequency.setValueAtTime(baseFreq * 0.85, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.09);
    g.gain.setValueAtTime(tierIdx >= 3 ? 0.12 : 0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch {}
}

export function playJackpot(isUr = false) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = isUr
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98]
      : [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.065;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(isUr ? 0.12 : 0.09, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    });
  } catch {}
}

// V2.0 策展小丑牌（Curio Balatro）递进升调连击音效（模仿筹码跳字 × 倍率核爆的解压手感）
export function playScoreTick(step = 0, isMult = false) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const base = isMult ? 420 : 320;
    const freq = Math.min(1800, base * Math.pow(1.09, Math.min(18, step)));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isMult ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.08);
    g.gain.setValueAtTime(isMult ? 0.09 : 0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  } catch {}
}

export function playBigScore() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.11, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  } catch {}
}


// V2.1 《大都会弹珠台（Curio Peggle）》物理弹跳递进音阶与狂热烟花音效
const PEGGLE_SCALE = [
  261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88,
  523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77,
  1046.5, 1174.66, 1318.51, 1567.98,
];

export function playPegLaunch() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } catch {}
}

export function playPegBounce(comboIdx = 0, pegKind = "blue") {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const freq = PEGGLE_SCALE[Math.min(PEGGLE_SCALE.length - 1, Math.max(0, comboIdx))];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = pegKind === "orange" ? "triangle" : pegKind === "purple" ? "sawtooth" : "sine";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.015, now + 0.14);
    g.gain.setValueAtTime(pegKind === "orange" ? 0.12 : 0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);

    if (pegKind === "orange" || pegKind === "purple") {
      // 高亮泛音：撞中橙色镇馆钉 / 紫色暴击钉的清脆钟声
      const hi = ctx.createOscillator();
      const hg = ctx.createGain();
      hi.type = "sine";
      hi.frequency.setValueAtTime(freq * 2, now);
      hg.gain.setValueAtTime(0.06, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      hi.connect(hg);
      hg.connect(ctx.destination);
      hi.start(now);
      hi.stop(now + 0.23);
    }
  } catch {}
}

export function playPegPowerup() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.11, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.27);
    });
  } catch {}
}

export function playFreeBall() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      const t0 = now + idx * 0.06;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.12, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
  } catch {}
}

export function playFeverFanfare() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // 欢乐颂风格胜利号角（C-E-G-C-E-G-C 阶梯爆发）
    const notes = [329.63, 329.63, 349.23, 392.0, 392.0, 349.23, 329.63, 293.66, 261.63, 329.63, 392.0, 523.25];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.095;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.13, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  } catch {}
}
