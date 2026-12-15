import { endSession } from "@/lib/session.ts";

export async function POST() {
  await endSession();
  return Response.json({ ok: true });
}
