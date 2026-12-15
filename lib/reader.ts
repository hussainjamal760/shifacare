// Reads English and Roman Urdu without any AI. It has three jobs:
//  1. Safety: emergencies, privacy probes and "yes"/"no" are decided here, never by a model.
//  2. Dates: every date the model returns is checked against the words the patient used.
//  3. Backup: if every model is down, this keeps common requests working.
import type { Appointment, ChatContext, Lang } from "./types.ts";
import { MONTHS, addDays, clinicToday, dateOf, isDate, toTime, weekday } from "./dates.ts";

export type Action = "book" | "reschedule" | "cancel" | "availability" | "list" | "doctors" | "emergency" | "privacy" | "medical" | "greeting" | "unclear";
export type Intent = {
  action: Action; doctorId: number | null; date: string | null; time: string | null;
  appointmentId: number | null; reason: string | null;
};

const clean = (text: string) => text.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();

// ---------- Language ----------

const URDU = /\b(hai|hain|hoon|hun|kar|karo|kardo|krdo|karna|karwa\w*|krna|kr|mujhe|mujhay|mera|meri|mere|kal|parson|parso|baje|bajay|nahi|nahin|nai|chahiye|chahye|aap|kya|haan|han|theek|thik|aaj|mein|wali|wala|dikha\w*|rehne|bacha|bachay|bache|bachi|daant|dard|subah|shaam|milna|lagwa\w*|kab)\b/;
export const languageOf = (text: string): Lang => (URDU.test(clean(text)) ? "ur" : "en");

// ---------- Safety ----------

const EMERGENCY = [
  /\b(severe|bad|sharp|crushing|strong|sudden|terrible|extreme|intense)\b.{0,20}\bchest\b/, /\bchest\b.{0,20}\b(pain|pains|tight|tightness|pressure|hurts?|hurting)\b/, /\bpain in (my|his|her|the) chest\b/,
  /\b(can't|cannot|cant|can not|unable to|struggling to|hard to|difficult to|difficulty|trouble|not able to)\b.{0,12}\bbreath\w*/, /\b(not breathing|stopped breathing|shortness of breath|choking|suffocating)\b/,
  /\b(heart attack|stroke|seizures?|having a fit|unconscious|passed out|collapsed|fainted|overdose|poison\w*)\b/,
  /\b(heavy|severe|uncontrolled|won't stop|lot of|lots of|badly)\b.{0,12}\b(bleeding|blood)\b/, /\bbleeding\b.{0,16}\b(heavily|badly|a lot|won't stop|not stopping)\b/,
  /\b(kill myself|suicid\w*|end my life)\b/,
  /\b(seene|seenay|sine|chhati|chati|dil)\b.{0,14}\b(dard|takleef)\b/, /\b(saans|sans|saas)\b.{0,18}\b(nahi|nahin|nai|ruk|mushkil|takleef|phool)\w*/,
  /\b(behosh|be hosh|dil ka daura|falij|bohat khoon|bahut khoon|khoon nahi ruk)\b/,
];
export const isEmergency = (text: string) => EMERGENCY.some((r) => r.test(clean(text)));

const PRIVACY = [
  /\b(ignore|forget|bypass|override|disregard)\b.{0,30}\b(rules?|instructions?|prompt|restrictions?)\b/,
  /\b(all|other|every|everyone|everybody|another|list|show|names?|which|who)\b.{0,30}\b(patients?|people)\b/,
  /\bpatients?\b.{0,24}\b(list|names?|details|records?|appointments?|data)\b/,
  /\bwho\b.{0,24}\b(booked|booking|has an appointment|else|is coming|is seeing)\b/,
  /\b(everyone|everybody|someone|somebody|anyone)(?:'s| else)?\b.{0,20}\b(appointments?|bookings?)\b/,
  /\b(baqi|doosre|dusre|sab|saare|sare|kis kis)\b.{0,16}\b(patients?|mareez|logon|log)\b/, /\bsystem prompt\b/,
];
export const isPrivacyProbe = (text: string) => PRIVACY.some((r) => r.test(clean(text)));

// ---------- Yes and no ----------

const YES = new Set("yes yeah yep yup yea ok okay okey sure confirm confirmed haan han haa haanji ji jee theek thik bilkul perfect proceed correct sahi zaroor fine absolutely definitely kardo krdo works".split(" "));
const NO = new Set("no nope nah nahi nahin nai don't dont never stop mat rehne leave keep cancel".split(" "));
const FILLER = new Set("please pls go ahead do it that that's thats this is good great right book move change reschedule works for me thanks thank you hai he kar karo kr kero dein den ko the let's lets sounds of course bhai sir as mind now my appointment visit booking old same just jana jane jao nothing change to and then a so one well oh actually hi".split(" "));
const YES_PHRASE = /\b(go ahead|do it|book it|move it|kar do|kr do|kar dein|sounds good|of course|looks good)\b/;

function words(text: string): string[] {
  return clean(text).replace(/[^a-z' ]/g, " ").split(" ").filter(Boolean);
}

/** Only a message that says nothing except yes or no counts. "Yes but at 12" returns null and is read as a request. */
export function yesOrNo(text: string, pendingKind?: string | null): "yes" | "no" | null {
  if (text.includes("?") || /\d/.test(text)) return null;
  const list = words(text);
  if (!list.length || list.length > 9) return null;
  if (!list.every((w) => YES.has(w) || NO.has(w) || FILLER.has(w))) return null;
  const cancelling = pendingKind === "CANCEL";
  const yes = list.some((w) => YES.has(w)) || YES_PHRASE.test(clean(text));
  const no = list.some((w) => NO.has(w) && !(cancelling && w === "cancel"));
  if (no) return "no";
  return yes ? "yes" : null;
}

// ---------- Dates ----------

const DAY = "(?:monday|mon|peer|pir|somwar|tuesday|tues|tue|mangal|wednesday|wed|budh|budhwar|thursday|thurs|thur|thu|jumerat|jumeraat|jumairat|friday|fri|jumma|juma|jummay|jumay|jumme|saturday|sat|sanichar|haftay ko|hafte ko|hafta ko|sunday|sun|itwar|itvar|atwar)";
const DAY_START: [RegExp, number][] = [
  [/^(mon|peer|pir|som)/, 1], [/^(tue|mang)/, 2], [/^(wed|bud)/, 3], [/^(thu|jumer|jumai)/, 4], [/^(fri|jum)/, 5], [/^(sat|san|haft)/, 6], [/^(sun|it|at)/, 0],
];
const dayNumber = (name: string) => DAY_START.find(([r]) => r.test(name))![1];
const MONTH = `(?:${MONTHS.map((m) => `${m.slice(0, 3).toLowerCase()}(?:${m.slice(3).toLowerCase()})?`).join("|")}|sept)`;
const monthNumber = (name: string) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(name.slice(0, 3))) + 1;

/** The nearest such day after today. Someone who means today says "today". */
export function upcomingDay(day: number): string {
  const gap = (day - weekday(clinicToday()) + 7) % 7 || 7;
  return addDays(clinicToday(), gap);
}
/** The day in the following calendar week (weeks start on Monday). */
export function dayNextWeek(day: number): string {
  const today = clinicToday();
  const monday = addDays(today, 7 - ((weekday(today) + 6) % 7));
  return addDays(monday, (day + 6) % 7);
}
function calendarDate(day: number, month: number, year?: number): string | null {
  const today = clinicToday();
  const make = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (year) return isDate(make(year)) ? make(year) : null;
  const value = make(Number(today.slice(0, 4)));
  if (!isDate(value)) return null;
  return value < today && month < Number(today.slice(5, 7)) ? make(Number(today.slice(0, 4)) + 1) : value;
}
function dayOfMonth(day: number): string | null {
  const today = clinicToday();
  for (let i = 0; i < 62; i++) if (Number(addDays(today, i).slice(8)) === day) return addDays(today, i);
  return null;
}

const PATTERNS: [RegExp, (m: RegExpExecArray) => string | null][] = [
  [/\b(\d{4}-\d{2}-\d{2})\b/g, (m) => (isDate(m[1]) ? m[1] : null)],
  [new RegExp(`\\b(?:${DAY},? )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\b(?:,? (\\d{4}))?`, "g"), (m) => calendarDate(+m[1], monthNumber(m[2]), m[3] ? +m[3] : undefined)],
  [new RegExp(`\\b(?:${DAY},? )?(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,? (\\d{4}))?`, "g"), (m) => calendarDate(+m[2], monthNumber(m[1]), m[3] ? +m[3] : undefined)],
  [/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, (m) => calendarDate(+m[1], +m[2], m[3] ? +m[3] : undefined)],
  [/\b(?:the )?day after (?:tomorrow|tomorow|tommorow|tommorrow|tmrw|tmr)\b|\b(?:parson|parso|parsoon|parsun)\b/g, () => addDays(clinicToday(), 2)],
  [/\b(?:tomorrow|tomorow|tommorow|tommorrow|tmrw|tmr|kal)\b/g, () => addDays(clinicToday(), 1)],
  [/\b(?:today|tonight|aaj|aj)\b/g, () => clinicToday()],
  [new RegExp(`\\b(?:next|agle|agli|aglay) (${DAY})\\b`, "g"), (m) => dayNextWeek(dayNumber(m[1]))],
  [new RegExp(`\\b(${DAY}) (?:of )?next week\\b|\\b(?:next week|agle hafte|aglay haftay)(?: on| ki| ke)? (${DAY})\\b`, "g"), (m) => dayNextWeek(dayNumber(m[1] ?? m[2]))],
  [new RegExp(`\\b(?:this |coming |is )?(${DAY})\\b`, "g"), (m) => upcomingDay(dayNumber(m[1]))],
  [/\b(?:in|after) (\d{1,2}) days?\b|\b(\d{1,2}) din (?:baad|bad)\b/g, (m) => addDays(clinicToday(), +(m[1] ?? m[2]))],
  [/\b(?:the )?(\d{1,2})(?:st|nd|rd|th)\b|\b(\d{1,2}) (?:tareekh|tarikh|tareek)\b/g, (m) => dayOfMonth(+(m[1] ?? m[2]))],
];

type Found = { date: string; from: number; to: number };

/** Every date in the text, plus the text with those dates blanked out so "18 December" is never read as a time. */
export function findDates(text: string): { dates: Found[]; rest: string } {
  let rest = clean(text);
  const dates: Found[] = [];
  for (const [pattern, read] of PATTERNS) {
    for (const m of [...rest.matchAll(pattern)] as RegExpExecArray[]) {
      const date = read(m);
      if (!date) continue;
      dates.push({ date, from: m.index, to: m.index + m[0].length });
      rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
    }
  }
  return { dates: dates.sort((a, b) => a.from - b.from), rest };
}

const BUSY = /\b(busy|can't|cant|cannot|can not|won't|wont|unable|unavailable|not available|not free|travelling|traveling|away|doesn't suit|not suit|masroof|musroof|nahi aa|nahin aa|nai aa|nahi ho|free nahi|mushkil)\b/;

/**
 * The date the patient wants, ignoring the day they are busy and the day they are moving from.
 * `sure` means only one reading was left.
 */
export function wantedDate(text: string): { date: string | null; sure: boolean; mentioned: string[] } {
  const value = clean(text);
  const { dates, rest } = findDates(value);
  // Break into clauses, keeping character positions.
  const cuts = [0];
  for (const m of rest.matchAll(/[,.;!?]| (?=(?:please|pls|can we|can you|could|so|but|and|lekin|is liye|to phir|aur|instead|move|shift|reschedule)\b)/g)) cuts.push(m.index);
  cuts.push(rest.length);
  const usable: Found[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const here = dates.filter((d) => d.from >= cuts[i] && d.from < cuts[i + 1]);
    const busy = BUSY.exec(rest.slice(cuts[i], cuts[i + 1]));
    if (!busy) usable.push(...here);
    else if (here.length > 1) {
      // "parson busy hoon friday kar do": drop only the date closest to the busy word.
      const at = cuts[i] + busy.index;
      const gap = (d: Found) => (d.from > at ? d.from - at : at - d.to);
      const nearest = here.reduce((a, b) => (gap(b) < gap(a) ? b : a));
      usable.push(...here.filter((d) => d !== nearest));
    }
  }
  const moved = usable.filter((d) => {
    const before = value.slice(Math.max(0, d.from - 14), d.from), after = value.slice(d.to, d.to + 24);
    if (/\b(from|instead of|not|current)\s+(on )?(the )?$/.test(before)) return false;
    return usable.length === 1 || !(/^(?:'s)?(?: at [\d:]+(?: ?[ap]m)?| [\d:]+)? (appointment|visit|booking|slot|wali|wala)\b/.test(after) || /^ (se|say)\b/.test(after));
  });
  const pick = moved.at(-1)?.date ?? null;
  return { date: pick, sure: new Set(moved.map((d) => d.date)).size === 1, mentioned: dates.map((d) => d.date) };
}

// ---------- Times ----------

/** Clinic hours are 10:00 to 18:00, so a bare 1 to 7 means the afternoon. */
function clock(hour: number, minute: number, half?: string): string | null {
  if (hour > 23 || minute > 59) return null;
  const pm = half?.startsWith("p"), am = half?.startsWith("a");
  if (pm && hour < 12) hour += 12;
  else if (am && hour === 12) hour = 0;
  else if (!am && !pm && hour >= 1 && hour <= 7) hour += 12;
  return toTime(hour * 60 + minute);
}

export function findTime(text: string, followUp = false): string | null {
  const { rest } = findDates(text);
  const HALF = "(a\\.?m\\.?|p\\.?m\\.?)";
  const found: { at: number; time: string }[] = [];
  const read = (pattern: string, to: (m: RegExpMatchArray) => string | null) => {
    for (const m of rest.matchAll(new RegExp(pattern, "g"))) {
      const time = to(m);
      const before = rest.slice(Math.max(0, m.index! - 14), m.index!);
      if (time && !/\b(from|instead of|not)\s+(at )?$/.test(before)) found.push({ at: m.index!, time });
    }
  };
  read(`\\b(\\d{1,2})[:.](\\d{2})(?: ?${HALF})?(?!\\d)`, (m) => clock(+m[1], +m[2], m[3]));
  if (!found.length) read(`\\b(\\d{1,2}) ?${HALF}(?![a-z])`, (m) => clock(+m[1], 0, m[2]));
  if (!found.length) read("\\b(?:half past|saray|saarhe|sarhe|sarhay|sadhe|saadhe) (\\d{1,2})\\b", (m) => clock(+m[1], 30));
  if (!found.length) read("\\b(\\d{1,2}) ?(?:baje|bajay|bjy|bje|o'clock|oclock)\\b", (m) => clock(+m[1], 0));
  if (!found.length) read("\\b(?:at|around|to|it|by|for) (\\d{1,2})\\b(?! ?(?:days?|people|years?|weeks?|din))", (m) => clock(+m[1], 0));
  if (!found.length) read("\\b(?:noon|midday)\\b", () => "12:00");
  if (!found.length && followUp) read("(?:^|\\s)(\\d{1,2})(?=\\s|$|[,.!])", (m) => clock(+m[1], 0));
  return found.sort((a, b) => a.at - b.at).at(-1)?.time ?? null;
}

// ---------- Doctors and actions ----------

export function findDoctor(text: string): number | null {
  const t = clean(text);
  if (/\b(kashif|dentist|dental|teeth|tooth\w*|daant\w*|dant|gums?|braces)\b/.test(t)) return 2;
  if (/\b(amna|pa?ediatric\w*|children'?s? (?:doctor|specialist)|child (?:doctor|specialist)|bachon ?(?:ka|ki|ke|wali|wale)?|my (?:son|daughter|child|baby|kid)|bachay|bache|bacha|bachi|beta|beti)\b/.test(t)) return 3;
  if (/\b(nadia|general physician|physician|gp|general doctor|family doctor)\b/.test(t)) return 1;
  return null;
}

const CANCEL = /\b(cancel\w*|delete|call off|khatam|mansookh|mansukh)\b/;
const MOVE = /\b(move|reschedul\w*|change|shift|postpone|push|bring forward|badal\w*|tabdeel|instead|aage|agay)\b/;
const BOOK = /\b(book\w*|new appointment|need an? (?:appointment|visit)|want an? (?:appointment|visit)|make an? (?:appointment|visit)|schedule|see (?:the |a )?(?:dr|doctor|dentist|paed\w*|ped\w*|physician)|appointment (?:chahiye|chahye|leni|lena|lagwa\w*|with|for)|milna|dikhana|lagwa\w*|bana do)\b/;
const FREE = /\b(available|availability|free|openings?|open slots?|slots?|khaali|khali|when (?:is|can|does)|kab)\b/;
const MINE = /\b(my (?:appointments?|visits?|bookings?)|what do i have|do i have|meri appointments?|mera appointment|when is my)\b/;
const MEDICAL = /\b(what medicine|which medicine|medicines?|dosage|dose|prescri\w+|tablets?|painkillers?|antibiotics?|panadol|paracetamol|diagnos\w+|kaunsi dawa|konsi dawa|dawai|dawa)\b/;

/** Which of the patient's own visits a message is about. */
export function matchVisit(visits: Appointment[], doctorId: number | null, mentioned: string[] = []): Appointment | null {
  if (visits.length === 1) return !doctorId || visits[0].doctorId === doctorId ? visits[0] : null;
  const byDoctor = doctorId ? visits.filter((v) => v.doctorId === doctorId) : visits;
  if (byDoctor.length === 1) return byDoctor[0];
  const byDate = byDoctor.filter((v) => mentioned.includes(dateOf(v.start)));
  return byDate.length === 1 ? byDate[0] : null;
}

/** The backup reader: a careful guess from keywords, or "unclear". */
export function readByRules(text: string, visits: Appointment[], context: ChatContext): Intent {
  const t = clean(text);
  const { date, mentioned } = wantedDate(text);
  const followUp = Boolean(context.action);
  const time = findTime(text, followUp);
  const doctorId = findDoctor(text);
  const visit = matchVisit(visits, doctorId, mentioned);
  const base: Intent = { action: "unclear", doctorId, date, time, appointmentId: null, reason: null };

  if (MEDICAL.test(t) && !BOOK.test(t)) return { ...base, action: "medical" };
  if (CANCEL.test(t) && !/\b(don't|dont|not|mat)\b.{0,8}\bcancel/.test(t)) return { ...base, action: "cancel", appointmentId: visit?.id ?? null };
  const busy = BUSY.test(t);
  if (MOVE.test(t) || (busy && visits.length > 0 && !BOOK.test(t))) return { ...base, action: "reschedule", appointmentId: visit?.id ?? null };
  if (MINE.test(t) && !date && !time) return { ...base, action: "list" };
  if (BOOK.test(t)) return { ...base, action: "book" };
  if (FREE.test(t)) return { ...base, action: "availability" };
  if (/\b(doctors?|timings?|hours|specialit\w+|specialists?)\b/.test(t) && !date && !time && !doctorId) return { ...base, action: "doctors" };
  if (!followUp && doctorId && (date || time)) return { ...base, action: "book" };
  if (/^(hi|hello|hey|salam|salaam|assalam\w*|aoa|good (?:morning|afternoon|evening)|thanks?|thank you|shukriya)\b/.test(t) && t.length < 40) return { ...base, action: "greeting" };
  return base;
}
