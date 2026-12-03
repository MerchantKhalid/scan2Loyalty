import { randomBytes } from "crypto";

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const token = (n = 24) => randomBytes(n).toString("base64url");
export const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

export function renderTemplate(t: string, vars: Record<string, string | number | undefined | null>) {
  return t.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(vars[k] ?? ""));
}

/** Returns E.164 or null. Requires an explicit country code. */
export function normalizePhone(raw: string): string | null {
  let p = raw.replace(/[\s\-().]/g, "");
  if (p.startsWith("00")) p = "+" + p.slice(2);
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : null;
}

export function eur(n: unknown, cur = "EUR") {
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: cur }).format(Number(n ?? 0));
}
export function fmtDate(d: Date | null | undefined, tz = "Europe/Lisbon") {
  return d ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(d) : "—";
}

function tzOffsetMs(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Wall-clock time in `tz` -> UTC Date (DST aware). */
export function zonedToUtc(y: number, m: number, d: number, h: number, tz: string, min = 0) {
  const guess = Date.UTC(y, m - 1, d, h, min, 0);
  const o1 = tzOffsetMs(new Date(guess), tz);
  let t = guess - o1;
  const o2 = tzOffsetMs(new Date(t), tz);
  if (o2 !== o1) t = guess - o2;
  return new Date(t);
}

export function startOfLocalDay(now: Date, tz: string, offsetDays = 0) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now).split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return zonedToUtc(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), 0, tz);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Next birthday occurrence at 10:00 restaurant-local time that is still in the future. */
export function nextBirthday(dob: Date, now: Date, tz: string) {
  const m = dob.getUTCMonth() + 1;
  const d = dob.getUTCDate();
  const localYear = Number(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric" }).format(now));
  let last = { year: localYear + 1, month: m, day: d, at: now };
  for (const y of [localYear, localYear + 1]) {
    const day = m === 2 && d === 29 && !isLeap(y) ? 28 : d;
    const at = zonedToUtc(y, m, day, 10, tz);
    last = { year: y, month: m, day, at };
    if (at > now) return last;
  }
  return last;
}

export function csv(rows: (string | number | null | undefined)[][]) {
  return rows
    .map((r) => r.map((c) => {
      let s = String(c ?? "");
      if (/^[=+\-@]/.test(s)) s = "'" + s; // CSV-injection guard
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","))
    .join("\n");
}

export const ageFrom = (dob: Date, now = new Date()) => {
  let a = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) a--;
  return a;
};
