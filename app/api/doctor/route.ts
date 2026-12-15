import { forRole } from "@/lib/session.ts";
import { staffState } from "@/lib/staff.ts";

// The doctor ID comes from the account, so a doctor sees only their own list.
export const GET = forRole("doctor", async ({ db, user }) => Response.json(await staffState(db, user.doctorId ?? -1)));
