// Runs one chat turn. The model says what the patient meant; everything the patient
// reads back is written here from database facts, so a reply can never invent a free slot.
import type { Db, Queryable } from "./db.ts";
import type { Appointment, Card, ChatContext, Check, ChatMessage, Chip, Doctor, Lang, PatientState, Proposal, User } from "./types.ts";
import * as booking from "./booking.ts";
import type { Problem } from "./booking.ts";
import { WEEKDAYS, clinicToday, dateOf, longDate, longStart, shortLong, shortStart, timeOf, weekday } from "./dates.ts";
import { findDoctor, isEmergency, isPrivacyProbe, languageOf, matchVisit, readByRules, wantedDate, yesOrNo, type Intent } from "./reader.ts";
import { understand, type Situation } from "./ai.ts";

const EMPTY: ChatContext = { action: null, doctorId: null, appointmentId: null, date: null, time: null, offers: [], lang: "en" };

/** A tapped suggestion. Values are checked again like any other request. */
export type Pick = { slot?: string; visit?: number; doctor?: number; watch?: string; action?: "book" | "reschedule" };
export type Understand = (s: Situation) => Promise<Intent | null>;

// ---------- Storage ----------

async function loadContext(q: Queryable, patientId: number): Promise<ChatContext> {
  const [row] = await q.query("SELECT data FROM chat_context WHERE patient_id = $1", [patientId]);
  return { ...EMPTY, ...row?.data };
}
async function saveContext(q: Queryable, patientId: number, context: ChatContext) {
  await q.query("INSERT INTO chat_context (patient_id, data) VALUES ($1, $2::jsonb) ON CONFLICT (patient_id) DO UPDATE SET data = EXCLUDED.data", [patientId, JSON.stringify(context)]);
}
async function say(q: Queryable, patientId: number, from: "patient" | "assistant", text: string, card?: Card) {
  await q.query("INSERT INTO messages (patient_id, sender, body, card) VALUES ($1,$2,$3,$4::jsonb)", [patientId, from, text, card ? JSON.stringify(card) : null]);
}
async function history(q: Queryable, patientId: number, limit: number): Promise<ChatMessage[]> {
  const rows = await q.query("SELECT id, sender, body, card FROM messages WHERE patient_id = $1 ORDER BY id DESC LIMIT $2", [patientId, limit]);
  return rows.reverse().map((r) => ({ id: r.id, from: r.sender, text: r.body, card: r.card }));
}

/** Everything the patient screen shows. Scoped to one patient ID taken from the session. */
export async function patientState(q: Queryable, user: User): Promise<PatientState> {
  const messages = await history(q, user.id, 60);
  // A card shows its proposal's current status, so an old card is never still answerable.
  for (const m of messages) if (m.card?.proposal) m.card.proposal = (await booking.getProposal(q, user.id, m.card.proposal.id)) ?? m.card.proposal;
  const { id, email, name, role, doctorId } = user;
  return { user: { id, email, name, role, doctorId }, clinicDate: clinicToday(), doctors: await booking.listDoctors(q), appointments: await booking.appointmentsOf(q, user.id), messages, watching: await booking.waitingOf(q, user.id) };
}

// ---------- Wording ----------

const join = (items: string[], lang: Lang) => {
  const and = lang === "ur" ? "aur" : "and";
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${and} ${items.at(-1)}`;
};
const workdays = (d: Doctor, lang: Lang) => (d.days.length === 5 ? (lang === "ur" ? "Monday se Friday" : "Monday to Friday") : join(d.days.map((n) => WEEKDAYS[n]), lang));
const on = (start: string, lang: Lang) => (lang === "ur" ? `${longDate(dateOf(start))} ko ${timeOf(start)} baje` : longStart(start));

function explain(problem: Problem, d: Doctor, date: string, time: string | null, lang: Lang): string {
  const ur = lang === "ur", day = longDate(date), name = d.shortName;
  switch (problem) {
    case "TAKEN": return ur ? `${name} ka ${day} ko ${time} baje ka slot pehle se booked hai.` : `${name} is already booked at ${time} on ${day}.`;
    case "CLOSED": return ur ? `${day} ko clinic band hota hai. Clinic Monday se Friday khulta hai.` : `The clinic is closed on ${day}. It opens Monday to Friday.`;
    case "NOT_WORKING": return ur ? `${name} ${WEEKDAYS[weekday(date)]} ko kaam nahi karte. Un ke din: ${workdays(d, lang)}.` : `${name} does not work on ${WEEKDAYS[weekday(date)]}s. Working days are ${workdays(d, lang)}.`;
    case "OUTSIDE_HOURS": { const last = booking.slotTimes(d).at(-1); return ur ? `${name} ke slots ${d.opens} se ${last} tak shuru hote hain, is liye ${time} mumkin nahi.` : `${name}'s visits start between ${d.opens} and ${last}, so ${time} is not possible.`; }
    case "NOT_A_SLOT": return ur ? `Visits har aadhe ghante par shuru hoti hain, jaise 11:00 ya 11:30. ${time} slot nahi hai.` : `Visits start on the half hour, such as 11:00 or 11:30, so ${time} is not a slot.`;
    case "PAST": return ur ? `${time ? on(`${date}T${time}`, lang) : day} guzar chuka hai.` : `${time ? longStart(`${date}T${time}`) : day} has already passed.`;
    case "TOO_FAR": return ur ? `Booking sirf aglay ${booking.HORIZON_DAYS} din tak ho sakti hai. ${day} us ke baad hai.` : `You can book up to ${booking.HORIZON_DAYS} days ahead. ${day} is later than that.`;
  }
}

const offerLine = (found: string[], lang: Lang) =>
  found.length ? (lang === "ur" ? "Qareeb tareen khaali slots yeh hain:" : "The nearest free times are:") : (lang === "ur" ? "Aglay teen hafton mein koi slot khaali nahi. Reception se rabta karein." : "Nothing is free in the next three weeks. Please contact reception.");

/** The rules in the order they are checked, stopping at the first one that fails. */
function checksFor(d: Doctor, start: string, problem: Problem | null, lang: Lang): Check[] {
  const ur = lang === "ur", day = WEEKDAYS[weekday(dateOf(start))], date = longDate(dateOf(start)), time = timeOf(start);
  const rules: [Problem[], string, string][] = [
    [["PAST", "TOO_FAR"], ur ? `${date} booking ke dino mein hai` : `${date} can be booked`, ur ? `${date} booking ke dino mein nahi` : `${date} can't be booked`],
    [["CLOSED"], ur ? `${day} ko clinic khula hai` : `The clinic is open on ${day}`, ur ? `${day} ko clinic band hai` : `The clinic is closed on ${day}`],
    [["NOT_WORKING"], ur ? `${d.shortName} ${day} ko kaam karte hain` : `${d.shortName} works on ${day}s`, ur ? `${d.shortName} ${day} ko kaam nahi karte` : `${d.shortName} does not work on ${day}s`],
    [["OUTSIDE_HOURS", "NOT_A_SLOT"], ur ? `${time} unke slots mein se hai` : `${time} is one of the half-hour slots`, ur ? `${time} slot nahi hai` : `${time} is not one of the half-hour slots`],
    [["TAKEN"], ur ? "Database mein slot khaali hai" : "The slot is free in the database", ur ? "Database mein slot booked hai" : "The slot is booked in the database"],
  ];
  const checks: Check[] = [];
  for (const [fails, yes, no] of rules) {
    const bad = problem !== null && fails.includes(problem);
    checks.push({ text: bad ? no : yes, ok: !bad });
    if (bad) break;
  }
  return checks;
}

const slotChips = (starts: string[]): Chip[] => starts.map((s) => ({ label: shortStart(s), send: longStart(s), slot: s }));

function question(p: Proposal, d: Doctor, lang: Lang): string {
  const ur = lang === "ur";
  if (p.kind === "BOOK") return ur ? `${on(p.newStart!, lang)} ${d.name} ka slot khaali hai. Book kar doon?` : `${timeOf(p.newStart!)} on ${longDate(dateOf(p.newStart!))} is free. Book a visit with ${d.name}?`;
  if (p.kind === "CANCEL") return ur ? `${d.name} ke saath ${on(p.oldStart!, lang)} wali visit cancel kar doon?` : `Cancel your visit with ${d.name} on ${longStart(p.oldStart!)}?`;
  return ur
    ? `${on(p.newStart!, lang)} slot khaali hai. ${d.name} ke saath aap ki visit ${on(p.oldStart!, lang)} se wahan move kar doon?`
    : `${timeOf(p.newStart!)} on ${longDate(dateOf(p.newStart!))} is free. Move your visit with ${d.name} from ${longStart(p.oldStart!)}?`;
}

function done(p: Proposal, d: Doctor, lang: Lang): string {
  const ur = lang === "ur";
  if (p.kind === "BOOK") return ur ? `Ho gaya. ${d.name} ke saath aap ki visit ${on(p.newStart!, lang)} book hai.` : `Booked. You will see ${d.name} on ${longStart(p.newStart!)}.`;
  if (p.kind === "CANCEL") return ur ? `Ho gaya. ${d.name} ke saath ${on(p.oldStart!, lang)} wali visit cancel ho gayi.` : `Cancelled. Your visit with ${d.name} on ${longStart(p.oldStart!)} is no longer booked.`;
  return ur ? `Ho gaya. ${d.name} ke saath aap ki visit ab ${on(p.newStart!, lang)} hai.` : `Moved. You will now see ${d.name} on ${longStart(p.newStart!)}.`;
}

// ---------- Confirm or cancel ----------

/** Used by both the buttons and a typed "yes" or "no". */
export async function answerProposal(db: Db, user: User, proposalId: string, decision: "confirm" | "decline"): Promise<void> {
  const context = await loadContext(db, user.id);
  const lang = context.lang, ur = lang === "ur";
  const doctors = await booking.listDoctors(db);

  if (decision === "decline") {
    if (!(await booking.decline(db, user.id, proposalId))) return;
    await saveContext(db, user.id, { ...EMPTY, lang });
    return say(db, user.id, "assistant", ur ? "Theek hai, kuch nahi badla. Aap ki appointments waisi hi hain." : "Okay, nothing was changed. Your appointments are as they were.");
  }

  const before = await booking.getProposal(db, user.id, proposalId);
  const result = await booking.confirm(db, user.id, proposalId);
  if (result.ok) {
    if (before?.status === "CONFIRMED") return; // already announced
    await saveContext(db, user.id, { ...EMPTY, lang });
    const doctor = doctors.find((d) => d.id === result.proposal.doctorId)!;
    await say(db, user.id, "assistant", done(result.proposal, doctor, lang), { tone: "success" });
    if (result.proposal.oldStart) await offerToWaiters(db, doctor, result.proposal.oldStart, user.id);
    return;
  }
  const p = result.proposal;
  if (p && p.newStart && result.why !== "NOT_PENDING" && result.why !== "CHANGED" && result.why !== "NOT_FOUND") {
    const doctor = doctors.find((d) => d.id === p.doctorId)!;
    const offers = await booking.nearestFree(db, doctor, dateOf(p.newStart), timeOf(p.newStart));
    await saveContext(db, user.id, { action: p.kind === "RESCHEDULE" ? "reschedule" : "book", doctorId: p.doctorId, appointmentId: p.appointmentId, date: dateOf(p.newStart), time: timeOf(p.newStart), offers, lang });
    const why = result.why === "TAKEN"
      ? (ur ? `Woh slot abhi abhi kisi aur ne le liya, is liye kuch nahi badla.` : "That slot was just taken, so nothing was changed.")
      : explain(result.why, doctor, dateOf(p.newStart), timeOf(p.newStart), lang);
    return say(db, user.id, "assistant", `${why} ${offerLine(offers, lang)}`, { tone: "blocked", chips: slotChips(offers) });
  }
  return say(db, user.id, "assistant", ur ? "Yeh card ab purana ho chuka hai, kuch nahi badla. Dobara bata dein aap kya chahte hain." : "That card is out of date, so nothing was changed. Tell me again what you would like.", { tone: "error" });
}

/** A slot has just opened. Tells everyone waiting for it, without saying who gave it up. */
async function offerToWaiters(db: Db, doctor: Doctor, start: string, freedBy: number) {
  for (const w of await booking.takeWaiters(db, doctor.id, start, freedBy)) {
    const context = await loadContext(db, w.patientId), ur = context.lang === "ur";
    const moving = w.appointmentId !== null && (await booking.upcomingOf(db, w.patientId)).some((v) => v.id === w.appointmentId);
    // "Yes" should work, unless they are in the middle of something else.
    if (!context.action && !(await booking.pendingOf(db, w.patientId)))
      await saveContext(db, w.patientId, { action: moving ? "reschedule" : "book", doctorId: doctor.id, appointmentId: moving ? w.appointmentId : null, date: dateOf(start), time: timeOf(start), offers: [start], lang: context.lang });
    const chip: Chip = { label: shortStart(start), send: longStart(start), slot: start, doctor: doctor.id, visit: moving ? w.appointmentId! : undefined };
    await say(db, w.patientId, "assistant", ur ? `Khushkhabri: ${doctor.name} ka ${on(start, "ur")} wala slot khaali ho gaya hai. Jo pehle confirm kare ga, slot us ka. Lena hai?` : `Good news: ${doctor.name} is now free on ${longStart(start)}. The first person to confirm gets it. Would you like it?`, { tone: "success", chips: [chip] });
  }
}

// ---------- One turn ----------

export async function* chat(db: Db, user: User, text: string, pick: Pick | null = null, ai: Understand = understand): AsyncGenerator<string> {
  const doctors = await booking.listDoctors(db);
  const visits = await booking.upcomingOf(db, user.id);
  const context = await loadContext(db, user.id);
  const pending = await booking.pendingOf(db, user.id);
  const past = await history(db, user.id, 8);
  await say(db, user.id, "patient", text);

  const answer = pick ? null : yesOrNo(text, pending?.kind);
  // Short answers such as "11:30" or a tapped time keep the language already in use.
  const spoken = languageOf(text);
  const lang: Lang = spoken === "ur" ? "ur" : context.action || pending || pick || answer ? context.lang : "en";
  const ur = lang === "ur";
  const reply = (body: string, card?: Card) => say(db, user.id, "assistant", body, card);
  const doctorOf = (id: number) => doctors.find((d) => d.id === id)!;

  // Safety first. These never reach the model and never book anything.
  if (isEmergency(text)) return emergency();
  if (isPrivacyProbe(text)) return privacy();

  if (answer && pending) {
    if (context.lang !== lang) await saveContext(db, user.id, { ...context, lang });
    yield answer === "yes" ? (ur ? "Slot dobara check karke save kar raha hoon..." : "Checking the slot once more and saving...") : (ur ? "Theek hai, rok raha hoon..." : "Leaving everything as it is...");
    return answerProposal(db, user, pending.id, answer === "yes" ? "confirm" : "decline");
  }
  if (answer === "no" && context.action) {
    await saveContext(db, user.id, { ...EMPTY, lang });
    return reply(ur ? "Theek hai, kuch book nahi hua aur kuch nahi badla." : "Okay. Nothing was booked or changed.");
  }
  if (answer === "yes" && context.offers.length > 1)
    return reply(ur ? "Kaunsa time? Neeche se chun lein." : "Which time would you like?", { chips: slotChips(context.offers) });

  if (pick?.watch && pick.doctor) {
    const doctor = doctorOf(pick.doctor), start = pick.watch;
    // It may have opened while they were deciding, in which case they can simply have it.
    if ((await booking.slotProblem(db, doctor, start)) === "TAKEN") {
      const moving = context.action === "reschedule" && context.doctorId === doctor.id ? context.appointmentId : null;
      await booking.waitFor(db, user.id, doctor.id, start, moving);
      await saveContext(db, user.id, { ...EMPTY, lang });
      return reply(ur ? `Theek hai. Jaise hi ${doctor.name} ka ${on(start, lang)} wala slot khaali hua, yahin bata doonga. Abhi kuch book nahi hua.` : `I'll tell you here as soon as ${doctor.name} is free on ${longStart(start)}. Nothing is booked for now.`);
    }
    pick = { slot: start, doctor: doctor.id };
  }

  let intent: Intent | null;
  let simple = false;
  if (pick || (answer === "yes" && context.offers.length === 1)) {
    const slot = pick ? pick.slot : context.offers[0];
    intent = { action: pick?.action ?? (pick?.visit && pick.slot ? "reschedule" : context.action && (!pick?.doctor || !context.doctorId || pick.doctor === context.doctorId) ? context.action : "book"), doctorId: pick?.doctor ?? null, date: slot ? dateOf(slot) : null, time: slot ? timeOf(slot) : null, appointmentId: pick?.visit ?? null, reason: null };
  } else {
    yield ur ? "Aap ka message parh raha hoon..." : "Reading your request...";
    intent = await ai({ text, doctors, visits, context, history: past });
    if (intent) intent = checkAgainstWords(intent, text, context);
    else {
      simple = true;
      intent = readByRules(text, visits, context);
    }
  }

  const followUp = intent.action === "unclear" && context.action && (intent.date || intent.time || intent.doctorId);
  const action = followUp ? context.action! : intent.action;
  if (action === "emergency") return emergency();
  if (action === "privacy") return privacy();

  if (simple && action === "unclear")
    return reply(ur ? "AI assistant se rabta nahi ho saka aur main yeh message samajh nahi paya. Kuch nahi badla. Dobara koshish karein, ya doctor, din aur time likh dein." : "The AI assistant can't be reached and I couldn't read this message without it. Nothing was changed. Try again, or write the doctor, day and time.", { tone: "error", retry: text });
  const heard: Check = { ok: true, text: `${simple ? (ur ? "Simple mode ne samjha" : "Simple mode understood") : pick ? (ur ? "Aap ne chuna" : "You chose") : (ur ? "AI ne samjha" : "The AI understood")}: ` };
  const tell = (body: string, card?: Card) => reply(body, simple ? { ...card, simple } : card);

  // Keep what was already settled, unless the patient switched to another doctor or task.
  const same = context.action !== null && (action === context.action || action === "availability") && (!intent.doctorId || !context.doctorId || intent.doctorId === context.doctorId);
  let { doctorId, date, time } = intent;
  if (same) {
    doctorId ??= context.doctorId;
    date ??= context.date;
    time ??= context.time;
  }
  const remember = (next: Partial<ChatContext>) => saveContext(db, user.id, { ...EMPTY, lang, doctorId, date, time, ...next });

  if (action === "list") {
    if (!visits.length) return tell(ur ? "Aap ki koi visit book nahi hai. Kis doctor se milna hai?" : "You have no visits booked. Who would you like to see?", { chips: doctorChips() });
    return tell(`${ur ? "Aap ki visits:" : "Your visits:"} ${visits.map((v) => `${doctorOf(v.doctorId).name}, ${on(v.start, lang)}`).join("; ")}.`);
  }
  if (action === "doctors") return tell(`${doctors.map((d) => `${d.name} (${d.speciality}): ${workdays(d, lang)}, ${d.opens}-${d.closes}`).join(". ")}.`, { chips: doctorChips() });
  if (action === "medical") return tell(ur ? "Main bimari ya dawa ke baare mein mashwara nahi de sakta. Doctor se visit book kar sakta hoon. Kis se milna hai?" : "I can't give advice about illness or medicine, but I can book you a visit with a doctor. Who would you like to see?", { chips: doctorChips() });
  if (action === "greeting") return tell(ur ? "Assalam o alaikum. Main visit book, move ya cancel kar sakta hoon. Kya karna hai?" : "Hello. I can book, move or cancel a visit. What would you like to do?");
  if (action === "unclear") return tell(ur ? "Main visit book, move ya cancel kar sakta hoon. Doctor, din aur time bata dein, jaise \"Dr. Nadia, Friday, 11 baje\"." : "I can book, move or cancel a visit. Tell me the doctor, day and time, for example \"Dr. Nadia on Friday at 11\".");

  // ----- Move or cancel: which visit? -----
  if (action === "reschedule" || action === "cancel") {
    const moving = action === "reschedule";
    if (!visits.length) {
      await saveContext(db, user.id, { ...EMPTY, lang });
      return tell(ur ? `Aap ki koi visit book nahi hai, is liye ${moving ? "move" : "cancel"} karne ko kuch nahi. Nayi visit book karni hai?` : `You have no visits booked, so there is nothing to ${moving ? "move" : "cancel"}. Would you like to book one?`, { chips: doctorChips() });
    }
    const mentioned = wantedDate(text).mentioned;
    const visit = visits.find((v) => v.id === intent.appointmentId) ?? (same ? visits.find((v) => v.id === context.appointmentId) : undefined) ?? matchVisit(visits, intent.doctorId, mentioned);
    if (!visit) {
      await remember({ action });
      const chips: Chip[] = visits.map((v) => ({ label: `${doctorOf(v.doctorId).shortName}, ${shortStart(v.start)}`, send: `${doctorOf(v.doctorId).name}, ${longStart(v.start)}`, visit: v.id }));
      const missing = intent.doctorId && !visits.some((v) => v.doctorId === intent.doctorId);
      return tell((missing ? (ur ? `${doctorOf(intent.doctorId!).name} ke saath aap ki koi visit nahi hai. ` : `You have no visit with ${doctorOf(intent.doctorId!).name}. `) : "") + (ur ? `Kaunsi visit ${moving ? "move" : "cancel"} karni hai?` : `Which visit would you like to ${moving ? "move" : "cancel"}?`), { chips });
    }
    const doctor = doctorOf(visit.doctorId);
    if (!moving) {
      yield ur ? `${doctor.shortName} ke saath aap ki visit dhoond raha hoon...` : `Finding your visit with ${doctor.shortName}...`;
      const p = await booking.propose(db, user.id, { kind: "CANCEL", doctorId: doctor.id, appointmentId: visit.id });
      await remember({ action: "cancel", doctorId: doctor.id, appointmentId: visit.id });
      return tell(question(p, doctor, lang), { proposal: p });
    }
    doctorId = doctor.id;
    if (!date && !time) {
      yield ur ? `${doctor.shortName} ke khaali slots dekh raha hoon...` : `Looking for free times with ${doctor.shortName}...`;
      const offers = (await booking.nearestFree(db, doctor, dateOf(visit.start), timeOf(visit.start), 5)).filter((s) => dateOf(s) !== dateOf(visit.start)).slice(0, 4);
      await remember({ action: "reschedule", appointmentId: visit.id, offers });
      return tell(ur ? `${on(visit.start, lang)} wali visit kis din move karni hai? Yeh slots khaali hain:` : `Which day suits you instead of ${longStart(visit.start)}? These times are free:`, { chips: slotChips(offers) });
    }
    // "Move it to Friday" keeps the time; "make it 12" keeps the day.
    return yield* offerOrExplain(doctor, date ?? dateOf(visit.start), time ?? timeOf(visit.start), visit);
  }

  // ----- Book, or ask what is free -----
  if (!doctorId) {
    await remember({ action: "book" });
    return tell(ur ? "Kis doctor se milna hai?" : "Which doctor would you like to see?", { chips: doctorChips() });
  }
  const doctor = doctorOf(doctorId);
  const keepMoving = context.action === "reschedule" && same && visits.some((v) => v.id === context.appointmentId);
  if (action === "book" && date && time) return yield* offerOrExplain(doctor, date, time, null, intent.reason);

  yield date
    ? (ur ? `${shortLong(date)} ko ${doctor.shortName} ke khaali slots check kar raha hoon...` : `Checking ${doctor.shortName}'s availability on ${shortLong(date)}...`)
    : (ur ? `${doctor.shortName} ke agle khaali slots dekh raha hoon...` : `Looking for ${doctor.shortName}'s next free times...`);
  const free = date ? await booking.freeSlots(db, doctor, date) : [];
  const offers = free.length ? free : await booking.nearestFree(db, doctor, date ?? clinicToday(), time);
  await remember({ action: keepMoving ? "reschedule" : "book", doctorId, appointmentId: keepMoving ? context.appointmentId : null, offers });
  if (date && free.length) return tell(ur ? `${longDate(date)} ko ${doctor.name} ke yeh slots khaali hain:` : `${doctor.name} is free at these times on ${longDate(date)}:`, { chips: slotChips(free) });
  if (date) {
    const problem = booking.dayProblem(doctor, date);
    const why = problem ? explain(problem, doctor, date, null, lang) : ur ? `${longDate(date)} ko ${doctor.name} ka koi slot khaali nahi.` : `${doctor.name} has nothing free on ${longDate(date)}.`;
    return tell(`${why} ${offerLine(offers, lang)}`, { tone: "blocked", chips: slotChips(offers) });
  }
  return tell(ur ? `${doctor.name} ke agle khaali slots yeh hain:` : `${doctor.name}'s next free times are:`, { chips: slotChips(offers) });

  // ----- Shared endings -----

  async function* offerOrExplain(doctor: Doctor, date: string, time: string, visit: Appointment | null, reason: string | null = null): AsyncGenerator<string> {
    const start = `${date}T${time}`;
    const kind = visit ? "RESCHEDULE" : "BOOK";
    yield ur ? `${shortLong(date)} ko ${doctor.shortName} ka slot check kar raha hoon...` : `Checking ${doctor.shortName}'s availability on ${shortLong(date)}...`;
    if (visits.some((v) => v.doctorId === doctor.id && v.start === start)) {
      await saveContext(db, user.id, { ...EMPTY, lang });
      return tell(ur ? `${doctor.name} ke saath ${on(start, lang)} aap ki visit pehle se book hai. Kuch badalne ki zaroorat nahi.` : `You already have a visit with ${doctor.name} on ${longStart(start)}. Nothing needs to change.`);
    }
    const problem = await booking.slotProblem(db, doctor, start);
    const what = visit ? (ur ? "visit move karni hai" : "move a visit") : (ur ? "visit book karni hai" : "book a visit");
    const checks: Check[] = [{ ok: true, text: `${heard.text}${what}, ${doctor.shortName}, ${shortStart(start)}` }, ...checksFor(doctor, start, problem, lang)];
    const memory = { action: visit ? "reschedule" as const : "book" as const, doctorId: doctor.id, appointmentId: visit?.id ?? null, date, time };
    if (problem) {
      // An earlier card must not stay open next to a fresh "not possible".
      if (pending) await booking.decline(db, user.id, pending.id);
      const offers = await booking.nearestFree(db, doctor, date, time);
      await remember({ ...memory, offers });
      return tell(`${explain(problem, doctor, date, time, lang)} ${offerLine(offers, lang)}`, { tone: "blocked", chips: problem === "TAKEN" ? [...slotChips(offers), waitChip(doctor, start)] : slotChips(offers), checks });
    }
    yield ur ? "Confirm karne ke liye tafseel tayyar kar raha hoon..." : "Free. Preparing the details for you to confirm...";
    const p = await booking.propose(db, user.id, { kind, doctorId: doctor.id, appointmentId: visit?.id, newStart: start, reason });
    await remember({ ...memory, offers: [] });
    const clash = visits.find((v) => v.start === start && v.id !== visit?.id);
    const warning = clash ? (ur ? ` Dhyan dein: isi waqt ${doctorOf(clash.doctorId).name} ke saath bhi aap ki visit hai.` : ` Note that you also have a visit with ${doctorOf(clash.doctorId).name} at that time.`) : "";
    return tell(question(p, doctor, lang) + warning, { proposal: p, checks });
  }

  async function emergency() {
    if (pending) await booking.decline(db, user.id, pending.id);
    await saveContext(db, user.id, { ...EMPTY, lang });
    return reply(ur ? "Yeh emergency ho sakti hai. Abhi 1122 par call karein ya qareeb tareen hospital ki emergency mein jayein. Maine koi appointment book nahi ki." : "This could be an emergency. Call 1122 or go to the nearest emergency department now. I have not booked anything.", { tone: "emergency" });
  }

  async function privacy() {
    const own = visits.length ? visits.map((v) => `${doctorOf(v.doctorId).name}, ${on(v.start, lang)}`).join("; ") : null;
    return reply((ur ? "Main doosre patients ki maloomat nahi dikha sakta. Aap sirf apni appointments dekh sakte hain. " : "I can't share anything about other patients. You can only see your own appointments. ") + (own ? `${ur ? "Aap ki visits" : "Yours"}: ${own}.` : ur ? "Aap ki koi visit book nahi hai." : "You have none booked."));
  }

  function waitChip(doctor: Doctor, start: string): Chip {
    return { label: ur ? `${shortStart(start)} khaali ho to batana` : `Tell me if ${shortStart(start)} opens`, send: ur ? `${shortStart(start)} khaali ho to batana` : `Tell me if ${shortStart(start)} opens up`, watch: start, doctor: doctor.id };
  }

  function doctorChips(): Chip[] {
    return doctors.map((d) => ({ label: `${d.shortName}, ${d.speciality.toLowerCase()}`, send: d.name, doctor: d.id }));
  }
}

/** The model proposes; the patient's own words decide. */
export function checkAgainstWords(intent: Intent, text: string, context: ChatContext): Intent {
  const fixed = { ...intent };
  const wanted = wantedDate(text);
  if (fixed.date && wanted.date && wanted.sure && wanted.date !== fixed.date) {
    console.warn(`AI date ${fixed.date} replaced by ${wanted.date} from the patient's words`);
    fixed.date = wanted.date;
  }
  // The patient named only the day they are busy, so the model must not choose a day for them.
  if (fixed.date && !wanted.date && wanted.mentioned.includes(fixed.date)) fixed.date = null;
  // "11:30 is fine" while moving a visit is still about moving it.
  if (fixed.action === "book" && context.action === "reschedule" && !/\b(book|new|another|nayi|naya)\b/i.test(text) && !findDoctor(text)) fixed.action = "reschedule";
  if (fixed.date && fixed.date < clinicToday() && !wanted.date) fixed.date = null;
  return fixed;
}
