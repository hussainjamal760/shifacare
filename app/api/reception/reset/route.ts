import { forRole } from "@/lib/session.ts";
import { staffState } from "@/lib/staff.ts";
import { resetDemo } from "@/lib/schema.ts";

export const POST = forRole("reception", async ({ db }) => {
  await db.tx(resetDemo);
  return Response.json(await staffState(db));
});
