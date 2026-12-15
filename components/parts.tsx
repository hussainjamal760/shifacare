import { shortDate } from "@/lib/dates.ts";

export const Brand = () => <span className="brand"><span className="pane lit" aria-hidden="true" />ShifaCare</span>;

export const ClinicDate = ({ date }: { date: string }) => (
  <p className="clinic-date">Clinic date: <strong>{shortDate(date)} {date.slice(0, 4)}</strong></p>
);

/** A half-hour slot is a window: dark glass when free, lit when someone has it. */
export const Pane = ({ lit = false }: { lit?: boolean }) => <span className={lit ? "pane lit" : "pane"} aria-hidden="true" />;

/** Windows lighting one after another: something is being checked. */
export const Checking = ({ large = false }: { large?: boolean }) => <span className={large ? "checking large" : "checking"} aria-hidden="true"><i /><i /><i /></span>;
