import { forRole } from "@/lib/session.ts";
import { answerProposal, patientState } from "@/lib/assistant.ts";

export const POST = forRole<{ params: Promise<{ id: string }> }>("patient", async ({ db, user }, request, { params }) => {
  const { id } = await params;
  const { decision } = await request.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/.test(id) || (decision !== "confirm" && decision !== "decline")) return Response.json({ error: "Choose Confirm or Cancel." }, { status: 400 });
  await answerProposal(db, user, id, decision);
  return Response.json(await patientState(db, user));
});
