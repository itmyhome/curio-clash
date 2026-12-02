// 游乐场 4 合 1 统一断点续玩持久化模块（按用户 ID 隔离 + 24 小时有效期 + 防异常容错）
const SAVE_TTL_MS = 24 * 60 * 60 * 1000;
const SAVE_VERSION = 1;

function keyFor(userId, game) {
  return `cc_arc_cp_${String(userId || "anon")}_${String(game)}`;
}

export function saveArcadeCheckpoint(userId, game, payload) {
  if (!userId || !game || !payload) return;
  try {
    localStorage.setItem(
      keyFor(userId, game),
      JSON.stringify({ v: SAVE_VERSION, savedAt: Date.now(), ...payload })
    );
  } catch {
    // 忽略隐私模式或配额不足异常，不影响游玩
  }
}

export function loadArcadeCheckpoint(userId, game) {
  if (!userId || !game) return null;
  try {
    const raw = localStorage.getItem(keyFor(userId, game));
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || obj.v !== SAVE_VERSION) {
      localStorage.removeItem(keyFor(userId, game));
      return null;
    }
    if (Date.now() - (Number(obj.savedAt) || 0) > SAVE_TTL_MS) {
      localStorage.removeItem(keyFor(userId, game));
      return null;
    }
    return obj;
  } catch {
    return null;
  }
}

export function clearArcadeCheckpoint(userId, game) {
  if (!userId || !game) return;
  try {
    localStorage.removeItem(keyFor(userId, game));
  } catch {}
}

export function hasArcadeCheckpoint(userId, game) {
  return Boolean(loadArcadeCheckpoint(userId, game));
}

export function hasAnyArcadeCheckpoint(userId) {
  if (!userId) return false;
  return ["suika", "match", "rush", "breaker", "survivors", "tower", "peggle"].some((g) => hasArcadeCheckpoint(userId, g));
}
