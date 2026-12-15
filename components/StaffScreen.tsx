"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { StaffAppointment } from "@/lib/booking.ts";
import type { StaffState } from "@/lib/staff.ts";
import type { Change, Doctor } from "@/lib/types.ts";
import { SLOT_MINUTES, addDays, dateOf, isWeekend, longDate, shortDate, shortStart, timeOf, toMinutes, toTime, weekday } from "@/lib/dates.ts";
import AppHeader from "./AppHeader.tsx";
import { Pane } from "./parts.tsx";

const REFRESH_MS = 3000;

const describe = (c: Change) =>
  c.action === "BOOK" ? `Booked for ${shortStart(c.newStart!)} by ${c.by}`
  : c.action === "CANCEL" ? `Cancelled by ${c.by}`
  : `Rescheduled from ${shortStart(c.oldStart!)} by ${c.by}`;

const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default function StaffScreen({ mode, name, initial }: { mode: "reception" | "doctor"; name: string; initial: StaffState }) {
  const [state, setState] = useState(initial);
  const [doctorId, setDoctorId] = useState(0);
  const [date, setDate] = useState("");
  const [offline, setOffline] = useState(false);
  const [toast, setToast] = useState("");
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [now, setNow] = useState(0);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const newest = useRef(Math.max(0, ...initial.appointments.flatMap((a) => a.changes.map((c) => c.id))));
  const busy = useRef(false);
  const { appointments, clinicDate } = state;
  const doctors = mode === "doctor" ? state.doctors.filter((d) => d.name === name) : state.doctors;

  useEffect(() => {
    setNow(Date.now());
    const load = async () => {
      if (document.hidden || busy.current) return;
      const r = await fetch(`/api/${mode}`, { cache: "no-store" }).catch(() => null);
      if (r?.status === 401) return window.location.assign("/");
      if (!r?.ok) return setOffline(true);
      const next: StaffState = await r.json();
      if (busy.current) return;
      setOffline(false); setNow(Date.now()); setState(next);
      const changes = next.appointments.flatMap((a) => a.changes.map((c) => ({ c, a })));
      const top = Math.max(0, ...changes.map(({ c }) => c.id));
      const latest = changes.filter(({ c }) => c.id > newest.current);
      newest.current = top; // also drops back to 0 after a reset elsewhere
      if (latest.length) {
        setFresh(new Set(latest.map(({ a }) => a.id)));
        const { a, c } = latest.sort((x, y) => y.c.id - x.c.id)[0];
        setToast(`${a.patient}: ${describe(c).toLowerCase().replace(/^./, (x) => x.toUpperCase())}`);
      }
    };
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => { setToast(""); setFresh(new Set()); }, 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function reset() {
    busy.current = true;
    setResetting(true); setResetError("");
    const r = await fetch("/api/reception/reset", { method: "POST" }).catch(() => null);
    const body = await r?.json().catch(() => null);
    busy.current = false;
    setResetting(false);
    if (!r?.ok) return setResetError(body?.error ?? "The connection dropped. Try again.");
    newest.current = 0;
    setState(body); setDoctorId(0); setDate(""); setFresh(new Set());
    dialog.current?.close();
    setToast("Demo data reset. The three starting appointments are back.");
  }

  const days = useMemo(() => {
    const list: string[] = [];
    for (let i = 0; list.length < 10; i++) if (!isWeekend(addDays(clinicDate, i))) list.push(addDays(clinicDate, i));
    return list;
  }, [clinicDate]);
  const booked = appointments.filter((a) => a.status === "BOOKED");
  const countOn = (d: string) => booked.filter((a) => dateOf(a.start) === d && (!doctorId || a.doctorId === doctorId)).length;
  const shown = appointments.filter((a) => (!doctorId || a.doctorId === doctorId) && (!date || dateOf(a.start) === date));
  // With no date chosen, the board opens on the latest change, which is what reception is looking for.
  const latest = booked.filter((a) => a.changes.length && (!doctorId || a.doctorId === doctorId)).sort((a, b) => b.changes[0].id - a.changes[0].id)[0];
  const boardDay = date || (latest && dateOf(latest.start)) || days.find((d) => countOn(d) > 0) || days[0];
  const filtered = Boolean(doctorId || date);

  return (
    <div className="app staff">
      <AppHeader clinicDate={clinicDate} name={mode === "reception" ? "Reception" : name} />
      <main className="staff-main">
        <div className="staff-title">
          <h1>{mode === "reception" ? "All appointments" : "My schedule"}</h1>
          <p className={offline ? "live off" : "live"} role="status">{offline ? "Connection lost. Showing the last update." : "Updates by itself"}</p>
          {mode === "reception" && <button className="button quiet" onClick={() => { setResetError(""); dialog.current?.showModal(); }}>Reset demo data</button>}
        </div>

        <div className="filters" role="group" aria-label="Filters">
          {mode === "reception" && (
            <label>Doctor
              <select value={doctorId} onChange={(e) => setDoctorId(Number(e.target.value))}>
                <option value={0}>All doctors</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          )}
          <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          {filtered && <button className="button quiet" onClick={() => { setDoctorId(0); setDate(""); }}>Clear filters</button>}
        </div>

        <section className="list" aria-labelledby="list-title">
          <h2 id="list-title">{filtered ? `${shown.length} matching` : "Every appointment"}</h2>
          {shown.length ? (
            <table>
              <thead><tr><th>Patient</th><th>Doctor</th><th>Date</th><th>Time</th><th>Status</th><th>Change history</th></tr></thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id} className={fresh.has(a.id) ? "fresh" : ""}>
                    <td data-label="Patient"><strong>{a.patient}</strong>{a.reason && <span className="reason">{a.reason}</span>}</td>
                    <td data-label="Doctor">{state.doctors.find((d) => d.id === a.doctorId)?.name}</td>
                    <td data-label="Date">{shortDate(dateOf(a.start))} {a.start.slice(0, 4)}</td>
                    <td data-label="Time">{timeOf(a.start)}</td>
                    <td data-label="Status"><span className={`status ${a.status.toLowerCase()}`}><Pane lit={a.status === "BOOKED"} />{a.status === "BOOKED" ? "Booked" : "Cancelled"}</span>{a.status === "BOOKED" && state.waiting[`${a.doctorId} ${a.start}`] > 0 && <span className="reason">{state.waiting[`${a.doctorId} ${a.start}`]} waiting for this slot</span>}</td>
                    <td data-label="Change history">
                      {a.changes.length ? <ol className="history">{a.changes.map((c) => <li key={c.id}>{describe(c)}{now > 0 && <span>{ago(c.at, now)}</span>}</li>)}</ol> : <span className="muted">No changes</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty"><p>{filtered ? "No appointments match these filters." : "No appointments yet."}</p>{filtered && <button className="button quiet" onClick={() => { setDoctorId(0); setDate(""); }}>Clear filters</button>}</div>
          )}
        </section>

        <section className="board" aria-labelledby="board-title">
          <h2 id="board-title">{longDate(boardDay)}</h2>
          <div className="day-strip" role="group" aria-label="Choose a day">
            {days.map((d) => (
              <button key={d} className="day" aria-pressed={d === boardDay} onClick={() => setDate(d === date ? "" : d)}>
                <span>{shortDate(d)}</span><span className="day-count">{countOn(d) ? `${countOn(d)} booked` : "Free"}</span>
              </button>
            ))}
          </div>
          {doctors.filter((d) => !doctorId || d.id === doctorId).map((d) => <Rail key={d.id} doctor={d} day={boardDay} booked={booked} fresh={fresh} />)}
        </section>
      </main>

      <div className="toast-area" role="status" aria-live="polite">{toast && <p className="toast">{toast}</p>}</div>

      {mode === "reception" && (
        <dialog ref={dialog} aria-labelledby="reset-title">
          <h2 id="reset-title">Reset demo data?</h2>
          <p>This deletes every appointment and chat, then restores the three starting appointments. It can't be undone.</p>
          {resetError && <p className="notice error" role="alert">{resetError}</p>}
          <div className="proposal-actions">
            <button className="button quiet" onClick={() => dialog.current?.close()} disabled={resetting}>Keep current data</button>
            <button className="button danger" onClick={reset} disabled={resetting}>{resetting ? "Resetting..." : "Reset demo data"}</button>
          </div>
        </dialog>
      )}
    </div>
  );
}

/** One doctor's day: a window per half hour, lit when someone has that slot. */
function Rail({ doctor, day, booked, fresh }: { doctor: Doctor; day: string; booked: StaffAppointment[]; fresh: Set<number> }) {
  const works = !isWeekend(day) && doctor.days.includes(weekday(day));
  const times: string[] = [];
  for (let m = toMinutes(doctor.opens); m < toMinutes(doctor.closes); m += SLOT_MINUTES) times.push(toTime(m));
  return (
    <div className="rail">
      <div className="rail-doctor"><strong>{doctor.name}</strong><span>{doctor.speciality}</span></div>
      {works ? (
        <ol>
          {times.map((t) => {
            const a = booked.find((b) => b.doctorId === doctor.id && b.start === `${day}T${t}`);
            return <li key={t} className={a ? (fresh.has(a.id) ? "taken fresh" : "taken") : ""}><span className="rail-time">{t}</span><Pane lit={Boolean(a)} /><span className="rail-name">{a?.patient ?? "Free"}</span></li>;
          })}
        </ol>
      ) : <p className="muted">Not working this day</p>}
    </div>
  );
}
