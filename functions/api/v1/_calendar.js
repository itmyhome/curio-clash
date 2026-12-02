// 全站业务日历。日期键使用 UTC+8，事件时间戳仍使用绝对时间。
const OFFSET_HOURS = 8;
const OFFSET_MS = OFFSET_HOURS * 60 * 60 * 1000;
export const SITE_UTC_OFFSET = `+${String(OFFSET_HOURS).padStart(2, "0")}:00`;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function siteDay(now = new Date()) {
  return new Date(Number(now) + OFFSET_MS).toISOString().slice(0, 10);
}

export function siteDayStartMs(day) {
  return Date.parse(`${day}T00:00:00${SITE_UTC_OFFSET}`);
}

// ISO 周键以业务日期为准。日期键按 UTC 解读只用于自然日运算。
export function siteWeek(day = siteDay()) {
  const thursday = new Date(day);
  const weekday = thursday.getUTCDay() || 7;
  thursday.setUTCDate(thursday.getUTCDate() + 4 - weekday);
  const year = thursday.getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday - yearStart) / DAY_MS / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function nextSiteMonthStartMs(day) {
  const [year, month] = day.split("-").map(Number);
  return Date.UTC(year, month, 1) - OFFSET_MS;
}

export function daysBetweenSiteDays(dayA, dayB) {
  if (!dayA || !dayB) return 1;
  const start = siteDayStartMs(dayA);
  const end = siteDayStartMs(dayB);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 1;
  return Math.max(0, (end - start) / DAY_MS);
}
