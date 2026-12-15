import { forRole } from "@/lib/session.ts";
import { patientState } from "@/lib/assistant.ts";

export const GET = forRole("patient", async ({ db, user }) => Response.json(await patientState(db, user)));
