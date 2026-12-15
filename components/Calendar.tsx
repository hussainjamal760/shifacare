"use client";
import { useMemo, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import type { Appointment, Chip, Doctor } from "@/lib/types.ts";
import { MONTHS, WEEKDAYS, addDays, dateOf, longDate, longStart, shortStart, timeOf, weekday } from "@/lib/dates.ts";
import { slotKey, timesOn } from "@/lib/slots.ts";

gsap.registerPlugin(useGSAP);

export type Choice = Omit<Chip, "label" | "send"> & { action?: "book" | "reschedule" };
type Props = {
  doctors: Doctor[]; clinicDate: string; until: string; taken: Set<string>; visits: Appointment[]; watching: { doctorId: number; start: string }[];
  doctorId: number; onDoctor: (id: number) => void; onChoose: (text: string, pick: Choice) => void;
};

const monthOf = (date: string) => date.slice(0, 7);
const shiftMonth = (month: string, by: number) => { const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`; };

/** A month of windows. Pick a day to open it, then tap a window. */
export default function Calendar({ doctors, clinicDate, until, taken, visits, watching, doctorId, onDoctor, onChoose }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const doctor = doctors.find((d) => d.id === doctorId) ?? doctors[0];
  const now = `${clinicDate}T09:00`;
  const open = (date: string) => date >= clinicDate && date <= until && timesOn(doctor, date).length > 0;
  const firstDay = (from: string) => { let d = from; for (let i = 0; i < 14 && !open(d); i++) d = addDays(d, 1); return d; };

  const [month, setMonth] = useState(() => monthOf(clinicDate));
  const [chosen, setChosen] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const day = chosen && open(chosen) ? chosen : firstDay(clinicDate);
  const slot = start && dateOf(start) === day && timesOn(doctor, day).includes(timeOf(start)) ? start : null;
  const mine = useMemo(() => new Set(visits.map((v) => slotKey(v.doctorId, v.start))), [visits]);
  const waiting = useMemo(() => new Set(watching.map((w) => slotKey(w.doctorId, w.start))), [watching]);
  const state = (s: string) => (mine.has(slotKey(doctor.id, s)) ? "yours" : s <= now ? "past" : taken.has(slotKey(doctor.id, s)) ? "taken" : "free");

  const cells = useMemo(() => {
    const first = `${month}-01`, lead = (weekday(first) + 6) % 7, list: (string | null)[] = Array(lead).fill(null);
    for (let d = first; monthOf(d) === month; d = addDays(d, 1)) list.push(d);
    return list;
  }, [month]);

  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from(".cell .mini", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.35, stagger: { amount: 0.35 }, ease: "back.out(2)", clearProps: "transform" });
  }, { scope: root, dependencies: [month, doctor.id] });
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from(".big-window", { y: 26, autoAlpha: 0, duration: 0.4, stagger: 0.05, ease: "power3.out", clearProps: "all" });
  }, { scope: root, dependencies: [day, doctor.id] });

  const own = visits.filter((v) => v.doctorId === doctor.id);
  const what = slot && state(slot);
  const choose = (text: string, pick: Choice) => { setStart(null); onChoose(text, pick); };

  return (
    <div ref={root} className="calendar">
      <div className="switch" role="group" aria-label="Doctor">{doctors.map((d) => <button key={d.id} aria-pressed={d.id === doctor.id} onClick={() => { onDoctor(d.id); setStart(null); }}>{d.shortName}<span>{d.speciality}</span></button>)}</div>

      <div className="month">
        <div className="month-head">
          <h3 aria-live="polite">{MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}</h3>
          <button className="round" aria-label="Previous month" disabled={month <= monthOf(clinicDate)} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <button className="round" aria-label="Next month" disabled={month >= monthOf(until)} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <div className="grid" role="group" aria-label="Days">
          {[1, 2, 3, 4, 5, 6, 0].map((n) => <span key={n} className="head" aria-hidden="true">{WEEKDAYS[n].slice(0, 3)}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={`gap${i}`} />;
            const times = open(d) ? timesOn(doctor, d).map((t) => state(`${d}T${t}`)) : [];
            const free = times.filter((s) => s === "free").length;
            return (
              <button key={d} className={`cell${d === clinicDate ? " today" : ""}`} disabled={!times.length} aria-pressed={d === day} onClick={() => { setChosen(d); setStart(null); }}
                aria-label={`${longDate(d)}${times.length ? `, ${free} free` : ", closed or doctor not in"}`}>
                <span className="number">{Number(d.slice(8))}</span>
                <span className="minis" aria-hidden="true">{times.map((s, k) => <i key={k} className={`mini ${s}`} />)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="day-open">
        <h3>{longDate(day)}</h3>
        <ul className="big-windows">
          {timesOn(doctor, day).map((t) => {
            const s = `${day}T${t}`, is = state(s), label = { free: "Free", taken: waiting.has(slotKey(doctor.id, s)) ? "You're waiting" : "Taken", yours: "Yours", past: "Past" }[is];
            return <li key={t}><button className={`big-window ${is}`} disabled={is === "past" || is === "yours"} aria-pressed={s === slot} onClick={() => setStart(s)}><span className="glass" aria-hidden="true" /><strong>{t}</strong><span>{label}</span></button></li>;
          })}
        </ul>
        {slot && (
          <div className="choice" role="status">
            <p><strong>{doctor.name}</strong>, {longStart(slot)}</p>
            {what === "free" && <>
              {own.map((v) => <button key={v.id} className="button confirm" onClick={() => choose(`Move my visit from ${shortStart(v.start)} to ${longStart(slot)}`, { slot, doctor: doctor.id, visit: v.id, action: "reschedule" })}>Move my {shortStart(v.start)} visit here</button>)}
              <button className={own.length ? "button quiet" : "button confirm"} onClick={() => choose(`Book ${doctor.name} on ${longStart(slot)}`, { slot, doctor: doctor.id, action: "book" })}>{own.length ? "Book a new visit" : "Ask for this window"}</button>
            </>}
            {what === "taken" && (waiting.has(slotKey(doctor.id, slot)) ? <p className="muted">We’ll tell you in the chat if it opens.</p> : <button className="button primary" onClick={() => choose(`Tell me if ${shortStart(slot)} opens up`, { watch: slot, doctor: doctor.id })}>Tell me if it opens</button>)}
          </div>
        )}
        {slot && what === "free" && <p className="muted">You will see the details and confirm in the chat. Nothing is booked yet.</p>}
      </div>
    </div>
  );
}
