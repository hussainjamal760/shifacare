import { shortDate } from "@/lib/dates.ts";

export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 32 24" width="34" height="26" aria-hidden="true">
        <path d="M4 18A12 12 0 0 1 28 18Z" fill="var(--lapis)" /><rect x="2" y="18" width="28" height="4" rx="2" fill="var(--lapis)" />
        <circle cx="16" cy="12.5" r="4" fill="var(--vermilion)" stroke="var(--orpiment)" strokeWidth="1.5" />
      </svg>
      ShifaCare
    </span>
  );
}

export const ClinicDate = ({ date }: { date: string }) => (
  <p className="clinic-date">Clinic date: <strong>{shortDate(date)} {date.slice(0, 4)}</strong></p>
);

/** A half-hour slot: an empty ring when free, holding the ball when booked. */
export const Socket = ({ booked = false, own = false }: { booked?: boolean; own?: boolean }) => (
  <span className={`socket${booked ? " booked" : ""}${own ? " own" : ""}`} aria-hidden="true">{booked && <span className="ball" />}</span>
);

/** The scribe's pen sweeping its minute dial: the assistant is working. */
export const Pen = () => (
  <svg className="pen" viewBox="0 0 40 26" width="40" height="26" aria-hidden="true">
    <path d="M4 22A16 16 0 0 1 36 22" fill="none" stroke="var(--edge)" strokeWidth="2.5" strokeDasharray="1 6.2" strokeLinecap="round" />
    <path className="pen-hand" d="M20 22V8" stroke="var(--lapis)" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

export const Bowl = () => (
  <svg className="bowl" viewBox="0 0 80 60" width="80" height="60" aria-hidden="true">
    <path className="bowl-dish" d="M22 14H58A18 17 0 0 1 22 14Z" fill="var(--orpiment)" stroke="var(--lapis)" strokeWidth="3" strokeLinejoin="round" />
    <path d="M6 24H74V46A10 10 0 0 1 64 56H16A10 10 0 0 1 6 46Z" fill="var(--lapis)" opacity=".22" />
    <path d="M6 8V46A10 10 0 0 0 16 56H64A10 10 0 0 0 74 46V8" fill="none" stroke="var(--lapis)" strokeWidth="3" strokeLinecap="round" />
  </svg>
);
