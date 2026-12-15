// Every rule about appointments lives here. The AI never reaches this file directly:
// it can only ask for a proposal, and only the signed-in patient can confirm one.
import type { Db, Queryable, Row } from "./db.ts";
import type { Appointment, Change, Doctor, Kind, Proposal, User } from "./types.ts";
import { SLOT_MINUTES, addDays, clinicNow, clinicToday, dateOf, isDate, isTime, isWeekend, timeOf, toMinutes, toTime, weekday } from "./dates.ts";

export const HORIZON_DAYS = 90;
const TS = (column: string) => `to_char(${column}, 'YYYY-MM-DD"T"HH24:MI')`;

export type Problem = "CLOSED" | "NOT_WORKING" | "OUTSIDE_HOURS" | "NOT_A_SLOT" | "PAST" | "TOO_FAR" | "TAKEN";

// ---------- Reading ----------

const toDoctor = (r: Row): Doctor => ({ id: r.id, name: r.name, shortName: r.short_name, speciality: r.speciality, days: r.days, opens: r.opens, closes: r.closes });
const toAppointment = (r: Row): Appointment => ({ id: r.id, doctorId: r.doctor_id, patientId: r.patient_id, start: r.start, status: r.status, reason: r.reason });
const toProposal = (r: Row): Proposal => ({ id: r.id, patientId: r.patient_id, kind: r.kind, appointmentId: r.appointment_id, doctorId: r.doctor_id, oldStart: r.old_at, newStart: r.new_at, reason: r.reason, status: r.status });

const APPOINTMENT = `SELECT id, doctor_id, patient_id, ${TS("starts_at")} AS start, status, reason FROM appointments`;
const PROPOSAL = `SELECT id, patient_id, kind, appointment_id, doctor_id, ${TS("old_start")} AS old_at, ${TS("new_start")} AS new_at, reason, status FROM proposals`;

export async function listDoctors(q: Queryable): Promise<Doctor[]> {
  return (await q.query("SELECT * FROM doctors ORDER BY id")).map(toDoctor);
}

/** Only ever called with the patient ID from the session. */
export async function appointmentsOf(q: Queryable, patientId: number): Promise<Appointment[]> {
  return (await q.query(`${APPOINTMENT} WHERE patient_id = $1 ORDER BY starts_at, id`, [patientId])).map(toAppointment);
}

export async function upcomingOf(q: Queryable, patientId: number): Promise<Appointment[]> {
  return (await appointmentsOf(q, patientId)).filter((a) => a.status === "BOOKED" && a.start > clinicNow());
}

export async function getProposal(q: Queryable, patientId: number, id: string): Promise<Proposal | null> {
  const [row] = await q.query(`${PROPOSAL} WHERE id = $1 AND patient_id = $2`, [id, patientId]);
  return row ? toProposal(row) : null;
}

export async function pendingOf(q: Queryable, patientId: number): Promise<Proposal | null> {
  const [row] = await q.query(`${PROPOSAL} WHERE patient_id = $1 AND status = 'PENDING'`, [patientId]);
  return row ? toProposal(row) : null;
}

export async function findUser(q: Queryable, where: { id: number } | { email: string }): Promise<(User & { passwordHash: string }) | null> {
  const [r] = "id" in where
    ? await q.query("SELECT * FROM users WHERE id = $1", [where.id])
    : await q.query("SELECT * FROM users WHERE email = $1", [where.email]);
  return r ? { id: r.id, email: r.email, name: r.name, role: r.role, doctorId: r.doctor_id, passwordHash: r.password_hash } : null;
}

export const isStart = (value: unknown): value is string =>
  typeof value === "string" && isDate(value.slice(0, 10)) && value[10] === "T" && isTime(value.slice(11));

// ---------- Slots ----------

/** Every half-hour start in the doctor's day. The last one begins 30 minutes before closing. */
export function slotTimes(doctor: Doctor): string[] {
  const times: string[] = [];
  for (let m = toMinutes(doctor.opens); m + SLOT_MINUTES <= toMinutes(doctor.closes); m += SLOT_MINUTES) times.push(toTime(m));
  return times;
}

/** Rules that need only the calendar, not the database. */
export function dayProblem(doctor: Doctor, date: string): Problem | null {
  if (date < clinicToday()) return "PAST";
  if (date > addDays(clinicToday(), HORIZON_DAYS)) return "TOO_FAR";
  if (isWeekend(date)) return "CLOSED";
  if (!doctor.days.includes(weekday(date))) return "NOT_WORKING";
  return null;
}

export function calendarProblem(doctor: Doctor, start: string): Problem | null {
  const day = dayProblem(doctor, dateOf(start));
  if (day) return day;
  if (start <= clinicNow()) return "PAST";
  const m = toMinutes(timeOf(start));
  if (m < toMinutes(doctor.opens) || m + SLOT_MINUTES > toMinutes(doctor.closes)) return "OUTSIDE_HOURS";
  if (m % SLOT_MINUTES !== 0) return "NOT_A_SLOT";
  return null;
}

export async function freeSlots(q: Queryable, doctor: Doctor, date: string): Promise<string[]> {
  if (!isDate(date) || dayProblem(doctor, date)) return [];
  const rows = await q.query(`SELECT ${TS("starts_at")} AS start FROM appointments WHERE doctor_id = $1 AND status = 'BOOKED' AND starts_at::date = $2::date`, [doctor.id, date]);
  const taken = new Set(rows.map((r) => r.start));
  return slotTimes(doctor).map((t) => `${date}T${t}`).filter((s) => s > clinicNow() && !taken.has(s));
}

export async function slotProblem(q: Queryable, doctor: Doctor, start: string): Promise<Problem | null> {
  const problem = calendarProblem(doctor, start);
  if (problem) return problem;
  return (await freeSlots(q, doctor, dateOf(start))).includes(start) ? null : "TAKEN";
}

/** Real free slots, closest to what was asked for: the same day first, then the next days the doctor works. */
export async function nearestFree(q: Queryable, doctor: Doctor, date: string, time: string | null, count = 4): Promise<string[]> {
  const from = date < clinicToday() ? clinicToday() : date;
  const target = time ? toMinutes(time) : toMinutes(doctor.opens);
  const distance = (s: string) => Math.abs(toMinutes(timeOf(s)) - target);
  const found: string[] = [];
  for (let i = 0; i <= 21 && found.length < count; i++) {
    const day = addDays(from, i);
    const closest = (await freeSlots(q, doctor, day)).sort((a, b) => distance(a) - distance(b));
    // Up to three on the requested day; otherwise two a day, so the patient sees more than one day.
    found.push(...closest.slice(0, Math.min(day === date ? 3 : 2, count - found.length)));
  }
  return found.sort();
}

// ---------- Changing ----------

export type Draft = { kind: Kind; doctorId: number; appointmentId?: number | null; newStart?: string | null; reason?: string | null };

/** Saves what the patient is being asked to agree to. Appointments are not touched. */
export async function propose(db: Db, patientId: number, draft: Draft): Promise<Proposal> {
  return db.tx(async (q) => {
    // Takes turns per patient, so two open tabs cannot leave two open cards.
    await q.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [patientId]);
    let oldStart: string | null = null;
    if (draft.kind !== "BOOK") {
      const [own] = await q.query(`${APPOINTMENT} WHERE id = $1 AND patient_id = $2 AND status = 'BOOKED'`, [draft.appointmentId, patientId]);
      if (!own) throw new Error("Appointment not found for this patient");
      oldStart = own.start;
    }
    await q.query("UPDATE proposals SET status = 'REPLACED' WHERE patient_id = $1 AND status = 'PENDING'", [patientId]);
    const [{ id }] = await q.query(
      "INSERT INTO proposals (patient_id, kind, appointment_id, doctor_id, old_start, new_start, reason) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [patientId, draft.kind, draft.kind === "BOOK" ? null : draft.appointmentId, draft.doctorId, oldStart, draft.kind === "CANCEL" ? null : draft.newStart, draft.reason ?? null]);
    return (await getProposal(q, patientId, id))!;
  });
}

export type Outcome =
  | { ok: true; proposal: Proposal }
  | { ok: false; why: "NOT_FOUND" | "NOT_PENDING" | "CHANGED" | Problem; proposal: Proposal | null };

/** The only function in the app that books, moves or cancels. */
export async function confirm(db: Db, patientId: number, proposalId: string): Promise<Outcome> {
  try {
    return await db.tx(async (q): Promise<Outcome> => {
      const [row] = await q.query(`${PROPOSAL} WHERE id = $1 AND patient_id = $2 FOR UPDATE`, [proposalId, patientId]);
      if (!row) return { ok: false, why: "NOT_FOUND", proposal: null };
      const p = toProposal(row);
      if (p.status === "CONFIRMED") return { ok: true, proposal: p }; // a double click is harmless
      if (p.status !== "PENDING") return { ok: false, why: "NOT_PENDING", proposal: p };

      const fail = async (why: "CHANGED" | Problem): Promise<Outcome> => {
        await q.query("UPDATE proposals SET status = 'FAILED' WHERE id = $1", [p.id]);
        return { ok: false, why, proposal: { ...p, status: "FAILED" } };
      };

      if (p.kind !== "BOOK") {
        const [own] = await q.query(`${APPOINTMENT} WHERE id = $1 AND patient_id = $2 FOR UPDATE`, [p.appointmentId, patientId]);
        if (!own || own.status !== "BOOKED" || own.start !== p.oldStart) return fail("CHANGED");
      }
      if (p.kind !== "CANCEL") {
        // Checked again now: the slot may have gone since the card was shown.
        const doctor = (await listDoctors(q)).find((d) => d.id === p.doctorId)!;
        const problem = await slotProblem(q, doctor, p.newStart!);
        if (problem) return fail(problem);
      }

      let appointmentId = p.appointmentId;
      if (p.kind === "BOOK") {
        const [created] = await q.query("INSERT INTO appointments (doctor_id, patient_id, starts_at, reason) VALUES ($1,$2,$3,$4) RETURNING id", [p.doctorId, patientId, p.newStart, p.reason]);
        appointmentId = created.id;
      } else if (p.kind === "RESCHEDULE") {
        await q.query("UPDATE appointments SET starts_at = $1 WHERE id = $2", [p.newStart, p.appointmentId]);
      } else {
        await q.query("UPDATE appointments SET status = 'CANCELLED' WHERE id = $1", [p.appointmentId]);
      }
      await q.query("INSERT INTO change_log (appointment_id, action, old_start, new_start, changed_by) VALUES ($1,$2,$3,$4,'patient')", [appointmentId, p.kind, p.oldStart, p.newStart]);
      await q.query("UPDATE proposals SET status = 'CONFIRMED', appointment_id = $2 WHERE id = $1", [p.id, appointmentId]);
      return { ok: true, proposal: { ...p, appointmentId, status: "CONFIRMED" } };
    });
  } catch (error: any) {
    if (error?.code !== "23505") throw error;
    // Another patient confirmed the same slot in the same instant. Postgres refused ours.
    await db.query("UPDATE proposals SET status = 'FAILED' WHERE id = $1 AND patient_id = $2", [proposalId, patientId]);
    return { ok: false, why: "TAKEN", proposal: await getProposal(db, patientId, proposalId) };
  }
}

export async function decline(q: Queryable, patientId: number, proposalId: string): Promise<boolean> {
  const rows = await q.query("UPDATE proposals SET status = 'DECLINED' WHERE id = $1 AND patient_id = $2 AND status = 'PENDING' RETURNING id", [proposalId, patientId]);
  return rows.length > 0;
}

// ---------- Staff views ----------

export type StaffAppointment = Appointment & { patient: string; changes: Change[] };

/** All visits for reception, or one doctor's own. Callers must check the role first. */
export async function staffAppointments(q: Queryable, doctorId: number | null = null): Promise<StaffAppointment[]> {
  const rows = await q.query(
    `SELECT a.id, a.doctor_id, a.patient_id, ${TS("a.starts_at")} AS start, a.status, a.reason, u.name AS patient
     FROM appointments a JOIN users u ON u.id = a.patient_id
     WHERE $1::int IS NULL OR a.doctor_id = $1::int ORDER BY a.starts_at, a.doctor_id, a.id`, [doctorId]);
  const log = await q.query(`SELECT id, appointment_id, action, ${TS("old_start")} AS old_at, ${TS("new_start")} AS new_at, changed_by, created_at FROM change_log ORDER BY id DESC`);
  return rows.map((r) => ({
    ...toAppointment(r), patient: r.patient,
    changes: log.filter((c) => c.appointment_id === r.id).map((c) => ({
      id: c.id, appointmentId: c.appointment_id, action: c.action, oldStart: c.old_at, newStart: c.new_at, by: c.changed_by, at: new Date(c.created_at).toISOString(),
    })),
  }));
}

/** Taken slots for the next working days, as "doctorId start". Times only: no patient is named or counted. */
export async function takenSlots(q: Queryable, days: string[]): Promise<string[]> {
  const rows = await q.query(`SELECT doctor_id, ${TS("starts_at")} AS start FROM appointments WHERE status = 'BOOKED' AND starts_at >= $1::date AND starts_at < $2::date + 1`, [days[0], days.at(-1)]);
  return rows.map((r) => `${r.doctor_id} ${r.start}`);
}

export function workingDays(count: number): string[] {
  const days: string[] = [];
  for (let d = clinicToday(); days.length < count; d = addDays(d, 1)) if (!isWeekend(d)) days.push(d);
  return days;
}

// ---------- Waiting for a taken slot ----------

export type Wait = { patientId: number; doctorId: number; start: string; appointmentId: number | null };

/** `appointmentId` is set when the patient wants to move an existing visit into the slot. */
export async function waitFor(q: Queryable, patientId: number, doctorId: number, start: string, appointmentId: number | null) {
  await q.query(`INSERT INTO waitlist (patient_id, doctor_id, starts_at, appointment_id) VALUES ($1,$2,$3,$4)
    ON CONFLICT (patient_id, doctor_id, starts_at) WHERE status = 'WAITING' DO UPDATE SET appointment_id = EXCLUDED.appointment_id`, [patientId, doctorId, start, appointmentId]);
}

export async function waitingOf(q: Queryable, patientId: number): Promise<{ doctorId: number; start: string }[]> {
  return (await q.query(`SELECT doctor_id, ${TS("starts_at")} AS start FROM waitlist WHERE patient_id = $1 AND status = 'WAITING' ORDER BY starts_at`, [patientId])).map((r) => ({ doctorId: r.doctor_id, start: r.start }));
}

/** Hands a freed slot to everyone waiting for it, once. Whoever confirms first gets it. */
export async function takeWaiters(q: Queryable, doctorId: number, start: string, exceptPatient: number): Promise<Wait[]> {
  const rows = await q.query(`UPDATE waitlist SET status = 'OFFERED' WHERE doctor_id = $1 AND starts_at = $2 AND status = 'WAITING' AND patient_id <> $3 RETURNING id, patient_id, appointment_id`, [doctorId, start, exceptPatient]);
  return rows.sort((a, b) => a.id - b.id).map((r) => ({ patientId: r.patient_id, doctorId, start, appointmentId: r.appointment_id }));
}

/** For reception: how many people are waiting for each taken slot. */
export async function waitCounts(q: Queryable): Promise<Record<string, number>> {
  const rows = await q.query(`SELECT doctor_id, ${TS("starts_at")} AS start, count(*)::int AS n FROM waitlist WHERE status = 'WAITING' GROUP BY doctor_id, starts_at`);
  return Object.fromEntries(rows.map((r) => [`${r.doctor_id} ${r.start}`, r.n]));
}
