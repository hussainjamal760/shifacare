import type { Db } from "./db.ts";
import { listDoctors, staffAppointments, waitCounts } from "./booking.ts";
import { clinicToday } from "./dates.ts";

export async function staffState(db: Db, doctorId: number | null = null) {
  return { clinicDate: clinicToday(), doctors: await listDoctors(db), appointments: await staffAppointments(db, doctorId), waiting: await waitCounts(db) };
}
export type StaffState = Awaited<ReturnType<typeof staffState>>;
