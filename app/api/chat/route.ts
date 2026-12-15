import { forRole } from "@/lib/session.ts";
import { chat, patientState, type Pick } from "@/lib/assistant.ts";
import { isStart } from "@/lib/booking.ts";

export const maxDuration = 45;

const id = (v: unknown) => (Number.isInteger(v) ? (v as number) : undefined);

/** Streams one JSON object per line: {status} while working, then {state} or {error}. */
export const POST = forRole("patient", async ({ db, user }, request) => {
  const body = await request.json().catch(() => ({}));
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 600) : "";
  if (!text) return Response.json({ error: "Write a message first." }, { status: 400 });
  const raw = body.pick;
  const pick: Pick | null = raw && typeof raw === "object"
    ? { slot: isStart(raw.slot) ? raw.slot : undefined, visit: id(raw.visit), doctor: [1, 2, 3].includes(raw.doctor) ? raw.doctor : undefined, watch: isStart(raw.watch) ? raw.watch : undefined, action: raw.action === "book" || raw.action === "reschedule" ? raw.action : undefined }
    : null;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (line: object) => { try { controller.enqueue(encoder.encode(JSON.stringify(line) + "\n")); } catch { /* the patient closed the page */ } };
      try {
        for await (const status of chat(db, user, text, pick)) send({ status });
        send({ state: await patientState(db, user) });
      } catch (error) {
        console.error(error);
        send({ error: "The clinic system didn't respond. Nothing was changed. Try again." });
      }
      try { controller.close(); } catch { /* already closed */ }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
});
