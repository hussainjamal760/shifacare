import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { connectLocal, prepare } from "../lib/db.ts";
import { resetDemo } from "../lib/schema.ts";
import { checkPassword } from "../lib/password.ts";
import * as b from "../lib/booking.ts";

const BILAL = 2, USAMA = 3, RABIA = 4, HIRA = 5;
const db = await prepare(await connectLocal());
const [nadia, kashif, amna] = await b.listDoctors(db);
beforeEach(() => db.tx(resetDemo));

const own = async (patient: number) => (await b.appointmentsOf(db, patient)).map((a) => [a.doctorId, a.start, a.status]);
const book = (patient: number, doctorId: number, newStart: string) => b.propose(db, patient, { kind: "BOOK", doctorId, newStart });

test("seed data is exactly the three visits, and demo passwords work", async () => {
  assert.deepEqual((await b.staffAppointments(db)).map((a) => [a.patient, a.doctorId, a.start, a.status, a.changes.length]), [
    ["Usama Tariq", 2, "2026-12-16T16:00", "BOOKED", 0],
    ["Bilal Hassan", 1, "2026-12-17T11:00", "BOOKED", 0],
    ["Rabia Anwar", 3, "2026-12-17T11:00", "BOOKED", 0],
  ]);
  assert.deepEqual(await own(HIRA), []);
  for (const name of ["reception", "bilal", "usama", "rabia", "hira", "nadia", "kashif", "amna"]) {
    const user = await b.findUser(db, { email: `${name}@shifacare.example` });
    assert.ok(user && checkPassword("Demo123!", user.passwordHash), name);
    assert.equal(checkPassword("demo123!", user.passwordHash), false);
  }
});

test("last slot starts 30 minutes before closing", () => {
  assert.deepEqual(b.slotTimes(nadia), ["10:00", "10:30", "11:00", "11:30", "12:00", "12:30"]);
  assert.equal(b.slotTimes(kashif).at(-1), "17:30");
});

test("calendar rules", () => {
  const cases: [b.Problem | null, typeof nadia, string][] = [
    [null, nadia, "2026-12-18T11:00"], [null, nadia, "2026-12-15T10:00"],
    ["CLOSED", nadia, "2026-12-19T11:00"], ["NOT_WORKING", kashif, "2026-12-22T16:00"],
    ["NOT_WORKING", amna, "2026-12-18T11:00"], ["OUTSIDE_HOURS", nadia, "2026-12-18T13:00"],
    ["OUTSIDE_HOURS", nadia, "2026-12-18T09:30"], ["NOT_A_SLOT", nadia, "2026-12-18T11:15"],
    ["PAST", nadia, "2026-12-14T11:00"], ["TOO_FAR", nadia, "2027-12-17T11:00"],
  ];
  for (const [expected, doctor, start] of cases) assert.equal(b.calendarProblem(doctor, start), expected, start);
});

test("nothing changes until the patient confirms; then the old slot is free", async () => {
  const [visit] = await b.upcomingOf(db, BILAL);
  const p = await b.propose(db, BILAL, { kind: "RESCHEDULE", doctorId: 1, appointmentId: visit.id, newStart: "2026-12-18T11:00" });
  assert.deepEqual(await own(BILAL), [[1, "2026-12-17T11:00", "BOOKED"]]);
  assert.equal((await b.confirm(db, BILAL, p.id)).ok, true);
  assert.deepEqual(await own(BILAL), [[1, "2026-12-18T11:00", "BOOKED"]]);
  assert.equal(await b.slotProblem(db, nadia, "2026-12-17T11:00"), null);
  const moved = (await b.staffAppointments(db)).find((a) => a.patient === "Bilal Hassan")!;
  assert.deepEqual([moved.changes[0].action, moved.changes[0].oldStart, moved.changes[0].newStart], ["RESCHEDULE", "2026-12-17T11:00", "2026-12-18T11:00"]);
});

test("declined and replaced cards cannot be confirmed", async () => {
  const first = await book(HIRA, 1, "2026-12-18T10:00");
  const second = await book(HIRA, 1, "2026-12-18T10:30");
  assert.equal((await b.confirm(db, HIRA, first.id)).ok, false);
  await b.decline(db, HIRA, second.id);
  assert.equal((await b.confirm(db, HIRA, second.id)).ok, false);
  assert.deepEqual(await own(HIRA), []);
});

test("two patients confirming one slot: exactly one gets it", async () => {
  const p1 = await book(HIRA, 1, "2026-12-18T11:00");
  const p2 = await book(USAMA, 1, "2026-12-18T11:00");
  const results = await Promise.all([b.confirm(db, HIRA, p1.id), b.confirm(db, USAMA, p2.id)]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const loser = results.find((r) => !r.ok)!;
  assert.equal(!loser.ok && loser.why, "TAKEN");
  assert.equal((await b.staffAppointments(db, 1)).filter((a) => a.start === "2026-12-18T11:00").length, 1);
});

test("the database itself refuses a second booking", async () => {
  await assert.rejects(db.query("INSERT INTO appointments (doctor_id, patient_id, starts_at) VALUES (1, 5, '2026-12-17 11:00')"), (e: any) => e.code === "23505");
});

test("double clicking Confirm books once", async () => {
  const p = await book(HIRA, 1, "2026-12-18T11:00");
  await Promise.all([b.confirm(db, HIRA, p.id), b.confirm(db, HIRA, p.id)]);
  assert.equal((await own(HIRA)).length, 1);
});

test("a patient cannot touch another patient's visit or card", async () => {
  const [visit] = await b.upcomingOf(db, BILAL);
  await assert.rejects(b.propose(db, HIRA, { kind: "CANCEL", doctorId: 1, appointmentId: visit.id }));
  const p = await b.propose(db, BILAL, { kind: "CANCEL", doctorId: 1, appointmentId: visit.id });
  assert.equal((await b.confirm(db, HIRA, p.id)).ok, false);
  assert.equal(await b.decline(db, HIRA, p.id), false);
  assert.deepEqual(await own(BILAL), [[1, "2026-12-17T11:00", "BOOKED"]]);
});

test("a cancelled visit frees its slot", async () => {
  const [visit] = await b.upcomingOf(db, RABIA);
  const p = await b.propose(db, RABIA, { kind: "CANCEL", doctorId: 3, appointmentId: visit.id });
  assert.equal((await b.confirm(db, RABIA, p.id)).ok, true);
  assert.equal(await b.slotProblem(db, amna, "2026-12-17T11:00"), null);
});

test("alternatives are free, close and never on a closed day", async () => {
  assert.deepEqual(await b.nearestFree(db, nadia, "2026-12-17", "11:00"), ["2026-12-17T10:00", "2026-12-17T10:30", "2026-12-17T11:30", "2026-12-18T11:00"]);
  assert.equal((await b.nearestFree(db, nadia, "2026-12-19", "11:00"))[0].slice(0, 10), "2026-12-21");
  const dentist = (await b.nearestFree(db, kashif, "2026-12-22", "16:00")).map((s) => s.slice(0, 10));
  assert.deepEqual([...new Set(dentist)], ["2026-12-23", "2026-12-25"]);
});

test("reset clears changes and restores the seed", async () => {
  const p = await book(HIRA, 1, "2026-12-18T11:00");
  await b.confirm(db, HIRA, p.id);
  await db.tx(resetDemo);
  assert.equal((await b.staffAppointments(db)).length, 3);
  assert.equal((await db.query("SELECT 1 FROM change_log")).length, 0);
});
