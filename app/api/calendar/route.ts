import { forRole } from "@/lib/session.ts";
import { HORIZON_DAYS, takenSlots } from "@/lib/booking.ts";
import { addDays, clinicToday } from "@/lib/dates.ts";

/** Taken slots for the bookable period. Times only, so patients can see what is free but not who has the rest. */
export const GET = forRole("patient", async ({ db }) => {
  const from = clinicToday(), to = addDays(from, HORIZON_DAYS);
  return Response.json({ from, to, taken: await takenSlots(db, [from, to]) });
});
