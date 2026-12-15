"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import type { Appointment, ChatMessage, Chip, Doctor, PatientState, Proposal } from "@/lib/types.ts";
import { clockAfter, downloadVisit } from "@/lib/calendar.ts";
import { dateOf, longDate, shortDate, timeOf } from "@/lib/dates.ts";
import AppHeader from "./AppHeader.tsx";
import { Pen, Socket } from "./parts.tsx";

gsap.registerPlugin(Flip, MotionPathPlugin);

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Long enough to read each step, short enough not to slow anyone down. */
const STEP_MS = 750;

type Failure = { text: string; retry?: () => void };

export default function PatientScreen({ initial }: { initial: PatientState }) {
  const [state, setState] = useState(initial);
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<"confirm" | "decline" | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const flip = useRef<Flip.FlipState | null>(null);
  const working = useRef(false);
  const { appointments, messages, doctors } = state;

  /** Records where the visits are, so the next render can glide them to their new places. */
  const apply = useCallback((next: PatientState) => {
    flip.current = Flip.getState("[data-flip-id]");
    setState(next);
  }, []);

  useLayoutEffect(() => {
    if (flip.current && !calm()) Flip.from(flip.current, { duration: 0.45, ease: "power2.out", absolute: false });
    flip.current = null;
  }, [appointments]);

  useEffect(() => {
    const box = log.current;
    box?.scrollTo({ top: box.scrollHeight, behavior: calm() ? "auto" : "smooth" });
  }, [messages.length, steps.length, sent, failure]);

  // Another device, or reception's reset, may have changed things while this tab was in the background.
  useEffect(() => {
    const refresh = async () => {
      if (document.hidden || working.current) return;
      const r = await fetch("/api/me", { cache: "no-store" }).catch(() => null);
      if (r?.status === 401) return window.location.assign("/");
      if (r?.ok && !working.current) apply(await r.json());
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => { document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, [apply]);

  async function send(text: string, pick?: Omit<Chip, "label" | "send">) {
    const message = text.trim();
    if (!message || working.current) return;
    working.current = true;
    setBusy(true); setFailure(null); setSent(message); setDraft("");
    setSteps(["Sending your message..."]);
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: message, pick }) });
      if (response.status === 401) return window.location.assign("/");
      if (!response.ok || !response.body) throw new Error((await response.json().catch(() => null))?.error);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "", shownAt = 0, first = true, finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        buffer += value ?? "";
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines.filter(Boolean)) {
          const event = JSON.parse(line);
          if (shownAt) await wait(Math.max(0, shownAt + STEP_MS - Date.now()));
          if (event.status) {
            const replace = first;
            first = false;
            setSteps((s) => (replace ? [event.status] : [...s, event.status]));
            shownAt = Date.now();
          } else if (event.state) { finished = true; apply(event.state); }
          else throw new Error(event.error);
        }
        if (done) break;
      }
      if (!finished) throw new Error();
    } catch (error) {
      const text = error instanceof Error && /[.]$/.test(error.message) ? error.message : "The connection dropped. Check My appointments, then try again.";
      setFailure({ text, retry: () => send(message, pick) });
      const r = await fetch("/api/me", { cache: "no-store" }).catch(() => null);
      if (r?.ok) apply(await r.json());
    } finally {
      working.current = false;
      setBusy(false); setSent(null); setSteps([]);
      if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
    }
  }

  async function decide(p: Proposal, decision: "confirm" | "decline", from: HTMLElement) {
    if (working.current) return;
    working.current = true;
    setDeciding(decision); setFailure(null);
    const start = from.getBoundingClientRect();
    try {
      const response = await fetch(`/api/proposals/${p.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      if (response.status === 401) return window.location.assign("/");
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error);
      const next: PatientState = body;
      const saved = next.messages.some((m) => m.card?.proposal?.id === p.id && m.card.proposal.status === "CONFIRMED");
      apply(next);
      if (decision === "confirm" && saved && p.kind !== "CANCEL") requestAnimationFrame(() => dropBall(start, next.appointments, p));
    } catch (error) {
      setFailure({ text: error instanceof Error && /[.]$/.test(error.message) ? error.message : "The connection dropped. Check My appointments before trying again." });
    } finally {
      working.current = false;
      setDeciding(null);
    }
  }

  const upcoming = appointments.filter((a) => a.status === "BOOKED");
  const cancelled = appointments.filter((a) => a.status === "CANCELLED");

  return (
    <div className="app patient">
      <AppHeader clinicDate={state.clinicDate} name={state.user.name} />
      <main className="patient-grid">
        <section className="chat" aria-label="Booking assistant">
          <h1 className="sr-only">Booking assistant</h1>
          <div className="chat-log" ref={log} role="log" aria-live="polite" tabIndex={0} aria-label="Conversation">
            {!messages.length && !sent && <Welcome name={state.user.name} visit={upcoming[0]} doctors={doctors} onAsk={(t) => send(t)} />}
            {messages.map((m, i) => (
              <Message key={m.id} message={m} doctors={doctors} last={i === messages.length - 1} busy={busy || deciding !== null} deciding={deciding} onPick={(c) => send(c.send, { slot: c.slot, visit: c.visit, doctor: c.doctor })} onDecide={decide} onRetry={(t) => send(t)} />
            ))}
            {sent && <p className="bubble">{sent}</p>}
            {busy && (
              <div className="steps" role="status">
                <Pen />
                <ul>{steps.map((s, i) => <li key={`${i}${s}`} className={i === steps.length - 1 ? "now" : "past"}>{s}</li>)}</ul>
              </div>
            )}
            {failure && (
              <div className="notice error" role="alert">
                <p>{failure.text}</p>
                {failure.retry && <button className="button quiet small" onClick={failure.retry}>Try again</button>}
              </div>
            )}
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
            <label htmlFor="message" className="sr-only">Your message</label>
            <textarea id="message" ref={input} rows={1} maxLength={600} value={draft} placeholder="Type in English or Roman Urdu" autoComplete="off"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
            <button className="button primary" disabled={busy || !draft.trim()}>Send</button>
          </form>
        </section>

        <aside className="visits" aria-labelledby="visits-title">
          <h2 id="visits-title">My appointments</h2>
          {!upcoming.length && <p className="empty">No visits booked. Ask for one in the chat.</p>}
          <ul className="visit-list">
            {upcoming.map((a) => <Visit key={a.id} visit={a} doctor={doctors.find((d) => d.id === a.doctorId)!} />)}
          </ul>
          {cancelled.length > 0 && (
            <details className="cancelled">
              <summary>Cancelled ({cancelled.length})</summary>
              <ul>{cancelled.map((a) => <li key={a.id}>{doctors.find((d) => d.id === a.doctorId)!.name}, {shortDate(dateOf(a.start))}, {timeOf(a.start)}</li>)}</ul>
            </details>
          )}
        </aside>
      </main>
    </div>
  );
}

/** The ball leaves the Confirm button and lands in the visit it just booked. */
function dropBall(from: DOMRect, appointments: Appointment[], p: Proposal) {
  const saved = appointments.find((a) => a.status === "BOOKED" && a.doctorId === p.doctorId && a.start === p.newStart);
  const target = saved && document.querySelector<HTMLElement>(`[data-visit="${saved.id}"] .socket`);
  if (!target || calm()) return;
  const to = target.getBoundingClientRect();
  if (to.width === 0) return;
  const ball = document.createElement("span");
  ball.className = "ball travelling";
  document.body.append(ball);
  const a = { x: from.left + from.width / 2, y: from.top + from.height / 2 }, b = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
  const real = target.querySelector(".ball");
  gsap.set(real, { opacity: 0 });
  gsap.set(ball, { xPercent: -50, yPercent: -50, ...a });
  gsap.timeline({ onComplete: () => { gsap.set(real, { clearProps: "opacity" }); ball.remove(); } })
    .to(ball, { duration: 0.75, ease: "power1.in", motionPath: { path: [a, { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 90 }, b], curviness: 1.2 } })
    .fromTo(target, { scale: 1.35 }, { scale: 1, duration: 0.5, ease: "bounce.out" });
}

function Visit({ visit, doctor }: { visit: Appointment; doctor: Doctor }) {
  return (
    <li className="visit" data-visit={visit.id} data-flip-id={`visit-${visit.id}`}>
      <Socket booked />
      <div>
        <p className="visit-time">{timeOf(visit.start)}</p>
        <p className="visit-date">{longDate(dateOf(visit.start))}</p>
        <p className="visit-doctor">{doctor.name}<span>{doctor.speciality}</span></p>
        {visit.reason && <p className="visit-reason">{visit.reason}</p>}
        <button className="link" onClick={() => downloadVisit(visit, doctor)}>Add to calendar<span className="sr-only">: {doctor.name}, {longDate(dateOf(visit.start))}</span></button>
      </div>
    </li>
  );
}

function Welcome({ name, visit, doctors, onAsk }: { name: string; visit?: Appointment; doctors: Doctor[]; onAsk: (t: string) => void }) {
  const doctor = doctors.find((d) => d.id === visit?.doctorId);
  const ideas = visit && doctor
    ? ["I'm busy that day. What else is free?", "Move my appointment to Friday", "Parson busy hoon, Friday kar do"]
    : ["Is Dr. Nadia free tomorrow?", "Book me with the dentist on Friday at 4", "Mujhe Dr. Nadia se jumma ko milna hai"];
  return (
    <div className="welcome">
      <h2>Hello, {name.split(" ")[0]}. What do you need?</h2>
      <p>Write it the way you would say it. I will check the schedule and show you the details. Nothing changes until you confirm.</p>
      <ul>{ideas.map((i) => <li key={i}><button className="idea" onClick={() => onAsk(i)}>{i}</button></li>)}</ul>
    </div>
  );
}

type MessageProps = {
  message: ChatMessage; doctors: Doctor[]; last: boolean; busy: boolean; deciding: "confirm" | "decline" | null;
  onPick: (c: Chip) => void; onDecide: (p: Proposal, d: "confirm" | "decline", from: HTMLElement) => void; onRetry: (t: string) => void;
};

function Message({ message, doctors, last, busy, deciding, onPick, onDecide, onRetry }: MessageProps) {
  if (message.from === "patient") return <p className="bubble"><span className="sr-only">You: </span>{message.text}</p>;
  const { card } = message;
  return (
    <div className={`answer${card?.tone ? ` ${card.tone}` : ""}`}>
      <p><span className="sr-only">Assistant: </span>{message.text}</p>
      {card?.simple && <p className="simple">The AI is not responding, so this was read in simple mode.</p>}
      {card?.tone === "emergency" && <a className="button danger" href="tel:1122">Call 1122</a>}
      {card?.proposal && <ProposalCard p={card.proposal} doctor={doctors.find((d) => d.id === card.proposal!.doctorId)!} busy={busy} deciding={deciding} onDecide={onDecide} />}
      {card?.retry && last && <button className="button quiet small" disabled={busy} onClick={() => onRetry(card.retry!)}>Try again</button>}
      {card?.chips && last && (
        <ul className="chips">
          {card.chips.map((c) => <li key={c.label}><button className="chip" disabled={busy} onClick={() => onPick(c)}>{c.slot && <Socket />}{c.label}</button></li>)}
        </ul>
      )}
    </div>
  );
}

const OUTCOME = { CONFIRMED: "Confirmed", DECLINED: "Cancelled by you. Nothing changed.", REPLACED: "Replaced by a newer request", FAILED: "Not saved" } as const;

function ProposalCard({ p, doctor, busy, deciding, onDecide }: { p: Proposal; doctor: Doctor; busy: boolean; deciding: MessageProps["deciding"]; onDecide: MessageProps["onDecide"] }) {
  const when = (start: string) => <><strong>{timeOf(start)}</strong><span>{longDate(dateOf(start))}</span></>;
  const open = p.status === "PENDING";
  const label = { BOOK: "Confirm booking", RESCHEDULE: "Confirm move", CANCEL: "Confirm cancellation" }[p.kind];
  const keep = p.kind === "CANCEL" ? "Keep my visit" : "Cancel";
  return (
    <div className={`proposal ${open ? "open" : "closed"}`} role="group" aria-label={`${label}: ${doctor.name}`}>
      <p className="proposal-doctor">{doctor.name}<span>{doctor.speciality}</span></p>
      <dl>
        {p.oldStart && <div className="old"><dt>{p.kind === "CANCEL" ? "Visit to cancel" : "Now"}</dt><dd>{when(p.oldStart)}</dd></div>}
        {p.newStart && <div className="new"><dt>{p.kind === "RESCHEDULE" ? "Move to" : "Visit"}</dt><dd>{when(p.newStart)}<span>until {clockAfter(p.newStart)}</span></dd></div>}
      </dl>
      {open ? (
        <>
          <div className="proposal-actions">
            <button className="button quiet" disabled={busy} onClick={(e) => onDecide(p, "decline", e.currentTarget)}>{deciding === "decline" ? "Closing..." : keep}</button>
            <button className={`button ${p.kind === "CANCEL" ? "danger" : "confirm"}`} disabled={busy} onClick={(e) => onDecide(p, "confirm", e.currentTarget)}>{deciding === "confirm" ? "Saving..." : label}</button>
          </div>
          <p className="hint">Nothing has changed yet.</p>
        </>
      ) : <p className={`outcome ${p.status.toLowerCase()}`}>{OUTCOME[p.status as keyof typeof OUTCOME]}</p>}
    </div>
  );
}
