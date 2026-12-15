// All clinic dates are plain local strings ("2026-12-18", "2026-12-18T11:00").
// The clinic has one time zone, so nothing here depends on the server's clock or zone.

export const SLOT_MINUTES = 30;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** The single source of "today". Set CLINIC_TODAY to move the whole app to another date. */
export function clinicToday(): string {
  const value = process.env.CLINIC_TODAY?.trim() || "2026-12-15";
  if (!isDate(value)) throw new Error(`CLINIC_TODAY must look like 2026-12-15, got "${value}"`);
  return value;
}

export const clinicNow = () => `${clinicToday()}T09:00`;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const isWeekend = (date: string) => weekday(date) === 0 || weekday(date) === 6;
export const dateOf = (start: string) => start.slice(0, 10);
export const timeOf = (start: string) => start.slice(11, 16);

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "Friday 18 December" */
export const shortLong = (date: string) =>
  `${WEEKDAYS[weekday(date)]} ${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
/** "Friday 18 December 2026" */
export const longDate = (date: string) => `${shortLong(date)} ${date.slice(0, 4)}`;
/** "Fri 18 Dec" */
export const shortDate = (date: string) =>
  `${WEEKDAYS[weekday(date)].slice(0, 3)} ${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3)}`;
/** "Friday 18 December 2026 at 11:00" */
export const longStart = (start: string) => `${longDate(dateOf(start))} at ${timeOf(start)}`;
/** "Fri 18 Dec, 11:00" */
export const shortStart = (start: string) => `${shortDate(dateOf(start))}, ${timeOf(start)}`;
/** The next given weekday strictly after a date. */
export const upcomingWeekday = (from: string, day: number) => addDays(from, (day - weekday(from) + 7) % 7 || 7);
