// The morning notification: when it goes out (each day at the chosen time in Belgium) and what it says.
import { addDays, dayOf } from "./sort.js";

const TZ = "Europe/Brussels";
const GRACE_MS = 15 * 60_000;

function parts(ms, tz) {
  const o = {};
  for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms))) o[p.type] = Number(p.value);
  return o;
}
// "2026-12-16" + "07:30" in Belgium → the moment (ms), also around the change to and from summer time.
export function zoned(day, time, tz = TZ) {
  const [y, m, d] = day.split("-").map(Number), [h, mi] = time.split(":").map(Number);
  const want = Date.UTC(y, m - 1, d, h, mi);
  let t = want;
  for (let i = 0; i < 3; i++) {
    const p = parts(t, tz);
    t -= Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - want;
  }
  return t;
}

// Today's moment until it is sent (or more than 15 minutes past), then tomorrow's. Null when switched off.
export function nextMorningAt({ on, time = "07:30", last = "" }, nowMs) {
  if (!on) return null;
  const today = dayOf(nowMs, TZ), at = zoned(today, time);
  if (last !== today && nowMs < at + GRACE_MS) return at;
  return zoned(addDays(today, 1), time);
}

const short = (s, n = 45) => { const c = Array.from(String(s)); return c.length > n ? c.slice(0, n - 1).join("") + "…" : c.join(""); };

// open = the tasks for today that are not ticked off (mails and own tasks), reauth = mailboxes that need
// signing in again (names). Null when there is nothing to say.
export function morningMessage(open, reauth = []) {
  const lines = [];
  if (open.length) {
    const names = open.slice(0, 3).map((t) => short(t.title));
    lines.push(`${open.length} ${open.length === 1 ? "taak" : "taken"} vandaag: ${names.join(", ")}${open.length > 3 ? ` en nog ${open.length - 3}` : ""}.`);
  }
  if (reauth.length) lines.push(`${reauth.join(" en ")}: opnieuw aanmelden in de app.`);
  return lines.length ? { title: "Mijn mailtaken", body: lines.join(" "), url: "/", tag: "morning" } : null;
}
