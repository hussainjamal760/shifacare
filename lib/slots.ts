// Slot arithmetic the browser needs for drawing. The server checks everything again before booking.
import type { Doctor } from "./types.ts";
import { SLOT_MINUTES, isWeekend, toMinutes, toTime, weekday } from "./dates.ts";

export const worksOn = (d: Doctor, date: string) => !isWeekend(date) && d.days.includes(weekday(date));

/** The doctor's half-hour starts on a date, or none if they are not in. */
export function timesOn(d: Doctor, date: string): string[] {
  if (!worksOn(d, date)) return [];
  const times: string[] = [];
  for (let m = toMinutes(d.opens); m + SLOT_MINUTES <= toMinutes(d.closes); m += SLOT_MINUTES) times.push(toTime(m));
  return times;
}

export const slotKey = (doctorId: number, start: string) => `${doctorId} ${start}`;
