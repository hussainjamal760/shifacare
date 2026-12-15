// Turns a chat answer into words that make sense without seeing the screen.
import type { ChatMessage, Lang } from "./types.ts";
import { MONTHS, WEEKDAYS, shortLong, dateOf, timeOf } from "./dates.ts";
import { languageOf } from "./reader.ts";

/** "16:30" becomes "4:30 PM", or "4:30 baje" in Roman Urdu. */
function sayTime(time: string, lang: Lang): string {
  const hour = Number(time.slice(0, 2)), minute = time.slice(3);
  const clock = `${hour % 12 || 12}${minute === "00" ? "" : `:${minute}`}`;
  return lang === "ur" ? `${clock} baje` : `${clock} ${hour < 12 ? "AM" : "PM"}`;
}

const DATE_WITH_YEAR = new RegExp(`((?:${WEEKDAYS.join("|")}) \\d{1,2} (?:${MONTHS.join("|")})) \\d{4}`, "g");

/** Short sentences, because some browsers stop reading long ones part way through. */
export function spoken(message: ChatMessage): { lang: Lang; lines: string[] } {
  const lang = languageOf(message.text), ur = lang === "ur", { card } = message;
  const tidy = (text: string) => text
    .replace(DATE_WITH_YEAR, "$1")
    .replace(/\b([01]\d|2[0-3]):([0-5]\d)(?: baje)?/g, (_, h, m) => sayTime(`${h}:${m}`, lang))
    .replace(/\bDr\. /g, "Doctor ")
    .replace(/\b1122\b/g, ur ? "gyarah baees" : "1 1 2 2");
  const parts = [message.text];
  const open = card?.proposal?.status === "PENDING";
  if (open) parts.push(ur ? "Haan ya nahi bolein." : "Say yes or no.");
  const slots = (card?.chips ?? []).filter((c) => c.slot).map((c) => `${shortLong(dateOf(c.slot!))}, ${timeOf(c.slot!)}.`);
  const others = (card?.chips ?? []).filter((c) => !c.slot && !c.watch).map((c) => `${c.label}.`);
  // With one time on offer the sentence above has already said it.
  if (slots.length > 1) parts.push(...slots, ur ? "Jo time chahiye woh bolein." : "Say the one you want.");
  parts.push(...others);
  if (card?.chips?.some((c) => c.watch)) parts.push(ur ? "Ya screen par dabayen, slot khaali hone par bata doonga." : "Or tap the last button, and I'll tell you if it opens.");
  return { lang, lines: parts.map(tidy).flatMap((p) => p.match(/[^.?!]+[.?!]*(?=\s|$)/g) ?? [p]).map((l) => l.trim()).filter(Boolean) };
}

/** Roman Urdu is written in Latin letters, which Hindi and Indian English voices read best. */
const WANTED: Record<Lang, string[]> = { en: ["en-GB", "en-IN", "en-US", "en"], ur: ["hi-IN", "hi", "en-IN", "en-GB", "en"] };

export function pickVoice<V extends { lang: string }>(voices: V[], lang: Lang): V | null {
  for (const tag of WANTED[lang]) {
    const found = voices.find((v) => v.lang.replace("_", "-").toLowerCase().startsWith(tag.toLowerCase()));
    if (found) return found;
  }
  return null;
}
