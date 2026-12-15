// Sorting mails into tasks with keywords (no AI): Vandaag, Deze week or Info, plus a deadline when the mail
// names one ("vervaldatum 18/12", "uiterlijk 5 januari"). Pure functions, tested in test/sort.test.mjs.

const MONTHS = {
  januari: 1, jan: 1, january: 1, februari: 2, feb: 2, february: 2, maart: 3, mrt: 3, march: 3,
  april: 4, apr: 4, mei: 5, may: 5, juni: 6, jun: 6, june: 6, juli: 7, jul: 7, july: 7,
  augustus: 8, aug: 8, august: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, october: 10, oct: 10,
  november: 11, nov: 11, december: 12, dec: 12,
};
// A date only counts as a deadline right after one of these words (at most 40 characters before it).
const DUE_WORDS = /(vervaldatum|vervaldag|vervalt|verval|uiterlijk|ten laatste|tegen|deadline|betalen voor|te betalen voor|betaal voor|graag voor|due|before|afspraak|gepland op)/i;
const NOISE = /(nieuwsbrief|newsletter|verificatiecode|verification code|beveiligingscode|eenmalige code|inlogcode|promo|korting|% off|sale|solden|webinar|uitverkoop|aanbieding|sudo)/i;
const URGENT = /(vervaldatum|vervalt|herinnering|aanmaning|laatste kans|dringend|vandaag|morgen|bevestig|actie vereist|action required|verloopt|onverwachte aanmelding|nieuwe aanmelding|security alert|beveiligingswaarschuwing)/i;
const ACTION = /(factuur|rekening|betaal|betaling|invullen|formulier|ondertekenen|teken|document|afspraak|uitnodiging|antwoord|vraag|bevestiging nodig|inschrijving|aanvraag)/i;

const pad = (n) => String(n).padStart(2, "0");
const key = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const real = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
export const addDays = (k, n) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
// The date of a moment in Belgium (YYYY-MM-DD).
export const dayOf = (ms, tz = "Europe/Brussels") => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(ms));

// The first deadline in the text, as YYYY-MM-DD: after a deadline word, not before the day the mail came
// (minus one) and at most 180 days ahead. A date without a year falls in the year that fits.
export function findDue(text, receivedDay, today) {
  const t = String(text || "");
  const re = new RegExp(
    `(?<![\\d])(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{2,4}))?(?![\\d])|(?<![\\p{L}\\d])(\\d{1,2}) (${Object.keys(MONTHS).join("|")})\\.?(?: (\\d{4}))?(?![\\p{L}])`,
    "giu");
  const from = addDays(receivedDay || today, -1), until = addDays(today, 180);
  for (const m of t.matchAll(re)) {
    if (!DUE_WORDS.test(t.slice(Math.max(0, m.index - 40), m.index))) continue;
    const d = Number(m[1] ?? m[4]);
    const mo = m[2] ? Number(m[2]) : MONTHS[m[5].toLowerCase()];
    let y = m[3] ?? m[6];
    const years = y ? [Number(y.length === 2 ? "20" + y : y)] : [Number(from.slice(0, 4)), Number(from.slice(0, 4)) + 1];
    for (const yy of years) {
      if (!real(yy, mo, d)) continue;
      const k = key(yy, mo, d);
      if (k >= from && k <= until) return k;
    }
  }
  return "";
}

// "RE: Fwd: Factuur december" → "Factuur december"
export function cleanSubject(s) {
  let t = String(s || "").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 5; i++) t = t.replace(/^(re|fw|fwd|tr|antw|antwoord|doorst|wg|aw)\s*:\s*/i, "");
  return (t || "(geen onderwerp)").slice(0, 120);
}

// One mail → { bucket: "vandaag" | "week" | "info", task, why, due }.
export function sortMail(mail, today) {
  const text = `${mail.subject || ""} ${mail.snippet || ""}`;
  const received = mail.date ? dayOf(Date.parse(mail.date)) : today;
  const due = findDue(text, received, today);
  let bucket = "info";
  if (NOISE.test(text)) bucket = "info";
  else if (due) bucket = due <= addDays(today, 1) ? "vandaag" : "week";
  else if (URGENT.test(text)) bucket = "vandaag";
  else if (ACTION.test(text)) bucket = "week";
  // The sender already shows on the card, so there is no separate "why" line.
  return { bucket, task: cleanSubject(mail.subject), why: "", due };
}
