import { test } from "node:test";
import assert from "node:assert/strict";
import { pickVoice, spoken } from "../lib/speech.ts";
import type { Card, ChatMessage, Proposal } from "../lib/types.ts";

const says = (text: string, card: Card | null = null) => spoken({ id: 1, from: "assistant", text, card } satisfies ChatMessage);
const proposal = (status: Proposal["status"]): Proposal => ({ id: "x", patientId: 2, kind: "BOOK", appointmentId: null, doctorId: 2, oldStart: null, newStart: "2026-12-18T16:00", reason: null, status });

test("dates lose the year and times are said the way people say them", () => {
  assert.equal(says("16:30 on Friday 18 December 2026 is free.").lines.join(" "), "4:30 PM on Friday 18 December is free.");
  assert.equal(says("Dr. Nadia Rehman is free on Friday 18 December 2026 at 11:00.").lines.join(" "), "Doctor Nadia Rehman is free on Friday 18 December at 11 AM.");
  const ur = says("Friday 18 December 2026 ko 16:00 baje slot khaali hai.");
  assert.deepEqual([ur.lang, ur.lines.join(" ")], ["ur", "Friday 18 December ko 4 baje slot khaali hai."]);
});

test("an open card asks for yes or no; an answered one does not", () => {
  assert.equal(says("Book a visit?", { proposal: proposal("PENDING") }).lines.at(-1), "Say yes or no.");
  assert.equal(says("Slot khaali hai. Book kar doon?", { proposal: proposal("PENDING") }).lines.at(-1), "Haan ya nahi bolein.");
  assert.deepEqual(says("Book a visit?", { proposal: proposal("CONFIRMED") }).lines, ["Book a visit?"]);
});

test("offered times are read out", () => {
  const { lines } = says("The nearest free times are:", { chips: [{ label: "Thu 17 Dec, 10:30", send: "", slot: "2026-12-17T10:30" }, { label: "Fri 18 Dec, 11:00", send: "", slot: "2026-12-18T11:00" }, { label: "Tell me", send: "", watch: "2026-12-17T11:00", doctor: 1 }] });
  const all = lines.join(" ");
  assert.match(all, /Thursday 17 December, 10:30 AM\. Friday 18 December, 11 AM\. Say the one you want\./);
  assert.match(all, /tell you if it opens/);
});

test("the emergency number is said digit by digit", () => {
  assert.match(says("Call 1122 now.").lines.join(" "), /1 1 2 2/);
});

test("voices: closest match first, and none is not an error", () => {
  const v = (lang: string) => ({ lang });
  assert.equal(pickVoice([v("de-DE"), v("en-US"), v("hi-IN")], "ur")?.lang, "hi-IN");
  assert.equal(pickVoice([v("de-DE"), v("en_US")], "en")?.lang, "en_US");
  assert.equal(pickVoice([v("de-DE")], "ur"), null);
});
