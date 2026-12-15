import type { Appointment, Doctor } from "./types.ts";
import { SLOT_MINUTES, dateOf, timeOf, toMinutes, toTime } from "./dates.ts";

export const clockAfter = (start: string) => toTime(toMinutes(timeOf(start)) + SLOT_MINUTES);

/** Pakistan is UTC+5 all year, so the file uses UTC and opens correctly in any time zone. */
export function visitFile(visit: Appointment, doctor: Doctor): string {
  const utc = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = dateOf(visit.start);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ShifaCare//Clinic visit//EN", "BEGIN:VEVENT",
    `UID:visit-${visit.id}@shifacare.example`, `DTSTAMP:${utc(day, "00:00")}`,
    `DTSTART:${utc(day, timeOf(visit.start))}`, `DTEND:${utc(day, clockAfter(visit.start))}`,
    `SUMMARY:${doctor.name} at ShifaCare`, "LOCATION:ShifaCare Family Clinic\\, Islamabad", "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

export function downloadVisit(visit: Appointment, doctor: Doctor) {
  const url = URL.createObjectURL(new Blob([visitFile(visit, doctor)], { type: "text/calendar" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `shifacare-${dateOf(visit.start)}.ics` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
