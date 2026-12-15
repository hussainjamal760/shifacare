import { forRole } from "@/lib/session.ts";
import { staffState } from "@/lib/staff.ts";

export const GET = forRole("reception", async ({ db }) => Response.json(await staffState(db)));
