"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { SplitText } from "gsap/SplitText";
import type { Appointment, ChatMessage, Chip, Doctor, PatientState, Proposal } from "@/lib/types.ts";
import { clockAfter, downloadVisit } from "@/lib/calendar.ts";
import { WEEKDAYS, addDays, dateOf, longDate, shortDate, shortStart, longStart, timeOf } from "@/lib/dates.ts";
import { slotKey, timesOn } from "@/lib/slots.ts";
import AppHeader from "./AppHeader.tsx";
import Calendar, { type Choice } from "./Calendar.tsx";
import Panel from "./Panel.tsx";
import { Checking, Pane } from "./parts.tsx";
import type { Rooms } from "./rooms.ts";
import { useSpeaker } from "./useSpeaker.ts";

gsap.registerPlugin(useGSAP, Flip, MotionPathPlugin, SplitText);

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Long enough to read each step, short enough not to slow anyone down. */
const STEP_MS = 750;
const POLL_MS = 5000;

type Failure = { text: string; retry?: () => void };
type Schedule = { until: string; taken: Set<string> };

/** The doctor the conversation is about: the latest card or name in the chat, else the next visit. */
function subject(messages: ChatMessage[], visits: Appointment[], doctors: Doctor[]): number {
  for (const m of [...messages].reverse().slice(0, 6)) {
    if (m.card?.proposal) return m.card.proposal.doctorId;
    const named = doctors.filter((d) => m.text.includes(d.shortName));
    if (named.length === 1) return named[0].id;
  }
  return visits[0]?.doctorId ?? doctors[0].id;
}

export default function PatientScreen({ initial }: { initial: PatientState }) {
  const [state, setState] = useState(initial);
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<"confirm" | "decline" | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [panel, setPanel] = useState<"calendar" | "doctor" | null>(null);
  const [looking, setLooking] = useState<number | null>(null); // a doctor the patient chose to look at
  const [schedule, setSchedule] = useState<Schedule>({ until: addDays(initial.clinicDate, 90), taken: new Set() });
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const flip = useRef<Flip.FlipState | null>(null);
  const working = useRef(false);
  const rooms = useRef<Rooms | null>(null);
  const { appointments, messages, doctors } = state;
  const speaker = useSpeaker(messages);

  const upcoming = useMemo(() => appointments.filter((a) => a.status === "BOOKED"), [appointments]);
  const cancelled = appointments.filter((a) => a.status === "CANCELLED");
  const doctorId = looking ?? subject(messages, upcoming, doctors);
  const doctor = doctors.find((d) => d.id === doctorId)!;
  // The windows behind the doctor show the day being discussed.
  const talk = messages.findLast((m) => m.card?.proposal?.doctorId === doctorId)?.card?.proposal?.newStart ?? upcoming.find((v) => v.doctorId === doctorId)?.start;
  const nextIn = useMemo(() => { let d = state.clinicDate; for (let i = 0; i < 8 && !timesOn(doctor, d).length; i++) d = addDays(d, 1); return d; }, [doctor, state.clinicDate]);
  const day = talk ? dateOf(talk) : nextIn;

  const loadSchedule = useCallback(async () => {
    const r = await fetch("/api/calendar", { cache: "no-store" }).catch(() => null);
    if (r?.ok) { const { to, taken } = await r.json(); setSchedule({ until: to, taken: new Set(taken) }); }
  }, []);

  /** Records where the visits are, so the next render can glide them to their new places. */
  const apply = useCallback((next: PatientState) => {
    flip.current = Flip.getState("[data-flip-id]");
    setState(next);
    loadSchedule();
  }, [loadSchedule]);

  useEffect(() => { loadSchedule(); }, [loadSchedule]);
  useLayoutEffect(() => {
    if (flip.current && !calm()) Flip.from(flip.current, { duration: 0.45, ease: "power2.out", absolute: false });
    flip.current = null;
  }, [appointments]);
  useEffect(() => {
    const box = log.current;
    if (!box) return;
    // Show the newest exchange from its start, so a long answer is never cut off at the top.
    const question = [...box.querySelectorAll<HTMLElement>(".bubble")].at(-1);
    const bottom = box.scrollHeight - box.clientHeight, top = question ? question.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 16 : bottom;
    box.scrollTo({ top: messages.at(-1)?.from === "assistant" && !sent ? Math.min(top, bottom) : bottom, behavior: calm() ? "auto" : "smooth" });
  }, [messages.length, steps.length, sent, failure]);

  // A slot may open, reception may reset, or the patient may be using another device.
  useEffect(() => {
    let mark = "";
    const refresh = async () => {
      if (document.hidden || working.current) return;
      const r = await fetch("/api/me", { cache: "no-store" }).catch(() => null);
      if (r?.status === 401) return window.location.assign("/");
      if (!r?.ok || working.current) return;
      const text = await r.text();
      if (text !== mark && mark) apply(JSON.parse(text));
      mark = text;
    };
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [apply]);

  /** A spoken request gets a spoken answer. */
  async function send(text: string, pick?: Choice, aloud = false) {
    const message = text.trim();
    if (!message || working.current) return;
    working.current = true;
    speaker.hush();
    speaker.answerAloud.current = aloud;
    setBusy(true); setFailure(null); setSent(message); setDraft(""); setLooking(null);
    setSteps(["Sending your message..."]);
    rooms.current?.react("checking");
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
            const named = doctors.find((d) => event.status.includes(d.shortName));
            if (named) setLooking(named.id); // the right doctor steps in while their day is checked
            setSteps((s) => (replace ? [event.status] : [...s, event.status]));
            shownAt = Date.now();
          } else if (event.state) { finished = true; setLooking(null); apply(event.state); }
          else throw new Error(event.error);
        }
        if (done) break;
      }
      if (!finished) throw new Error();
      rooms.current?.react("done");
    } catch (error) {
      const text = error instanceof Error && /[.]$/.test(error.message) ? error.message : "The connection dropped. Check My appointments, then try again.";
      rooms.current?.react("idle");
      setFailure({ text, retry: () => send(message, pick, aloud) });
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
    speaker.hush();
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
      if (decision === "confirm" && saved) {
        rooms.current?.react("done");
        if (p.kind !== "CANCEL") requestAnimationFrame(() => lightWindow(start, next.appointments, p));
      }
    } catch (error) {
      setFailure({ text: error instanceof Error && /[.]$/.test(error.message) ? error.message : "The connection dropped. Check My appointments before trying again." });
    } finally {
      working.current = false;
      setDeciding(null);
    }
  }

  const meet = (id: number) => { setLooking(id); setPanel("doctor"); };
  const choose = (text: string, pick: Choice) => { setPanel(null); send(text, pick); };

  return (
    <div className="app patient">
      <AppHeader clinicDate={state.clinicDate} name={state.user.name} />
      <main className="desk">
        <section className="room" aria-label="Your doctor and visits">
          <Room rooms={rooms} doctor={doctor} day={day} taken={schedule.taken} />
          <div className="room-title">
            <button className="doctor-name" onClick={() => setPanel("doctor")} aria-label={`About ${doctor.name}`}><DoctorName key={doctor.id} name={doctor.name} /><i className="plus" aria-hidden="true" /></button>
            <p>{doctor.speciality}</p>
          </div>
          <div className="room-switch" role="group" aria-label="Meet a doctor">{doctors.map((d) => <button key={d.id} aria-pressed={d.id === doctorId} onClick={() => setLooking(d.id)}>{d.shortName.replace("Dr. ", "")}</button>)}</div>

          <aside className="visits" aria-labelledby="visits-title">
            <h2 id="visits-title">My appointments</h2>
            {!upcoming.length && <p className="empty">No visits booked. Ask for one in the chat.</p>}
            <ul className="visit-list">
              {upcoming.map((a) => <Visit key={a.id} visit={a} doctor={doctors.find((d) => d.id === a.doctorId)!} onMeet={meet} />)}
              {state.watching.map((w) => <li key={slotKey(w.doctorId, w.start)} className="waiting"><Pane /><p>Waiting for <strong>{shortStart(w.start)}</strong> with {doctors.find((d) => d.id === w.doctorId)!.shortName}</p></li>)}
            </ul>
            {cancelled.length > 0 && (
              <details className="cancelled">
                <summary>Cancelled ({cancelled.length})</summary>
                <ul>{cancelled.map((a) => <li key={a.id}>{doctors.find((d) => d.id === a.doctorId)!.name}, {shortStart(a.start)}</li>)}</ul>
              </details>
            )}
          </aside>
        </section>

        <section className="chat" aria-label="Booking assistant">
          <h1 className="sr-only">Booking assistant</h1>
          {speaker.able && (
            <div className="chat-top">
              <button type="button" role="switch" aria-checked={speaker.always} className="aloud" onClick={() => speaker.setAlways(!speaker.always)}><i aria-hidden="true" />Read answers aloud</button>
              {speaker.speaking !== null && <button type="button" className="link" onClick={speaker.hush}>Stop speaking</button>}
            </div>
          )}
          <div className="chat-log" ref={log} role="log" aria-live="polite" tabIndex={0} aria-label="Conversation">
            {!messages.length && !sent && <Welcome name={state.user.name} visit={upcoming[0]} onAsk={(t) => send(t)} onCalendar={() => setPanel("calendar")} />}
            {messages.map((m, i) => (
              <Message key={m.id} message={m} doctors={doctors} last={i === messages.length - 1} busy={busy || deciding !== null} deciding={deciding} onMeet={meet}
                speaking={speaker.speaking === m.id} onListen={speaker.able ? () => (speaker.speaking === m.id ? speaker.hush() : speaker.say(m)) : undefined}
                onPick={(c) => send(c.send, { slot: c.slot, visit: c.visit, doctor: c.doctor, watch: c.watch })} onDecide={decide} onRetry={(t) => send(t)} />
            ))}
            {sent && <p className="bubble">{sent}</p>}
            {busy && (
              <div className="steps" role="status">
                <Checking />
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
            <textarea id="message" ref={input} rows={1} maxLength={600} value={draft} placeholder="Type your request" autoComplete="off"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
            <Voice busy={busy} onStart={() => { speaker.hush(); speaker.unlock(); }} onWords={setDraft} onDone={(t) => send(t, undefined, true)} />
            <button className="button primary" disabled={busy || !draft.trim()}>Send</button>
          </form>
        </section>

        <nav className="side" aria-label="More">
          <button className="tab accent" onClick={() => setPanel("calendar")}><span>Calendar</span><i aria-hidden="true" /></button>
          <button className="tab" onClick={() => setPanel("doctor")}><span>Doctors</span><i aria-hidden="true" /></button>
        </nav>
      </main>

      <Panel open={panel === "calendar"} title="Choose a window" onClose={() => setPanel((p) => (p === "calendar" ? null : p))} light>
        <Calendar doctors={doctors} clinicDate={state.clinicDate} until={schedule.until} taken={schedule.taken} visits={upcoming} watching={state.watching} doctorId={doctorId} onDoctor={setLooking} onChoose={choose} />
      </Panel>
      <Panel open={panel === "doctor"} title={doctor.name} onClose={() => setPanel((p) => (p === "doctor" ? null : p))}>
        <DoctorSheet doctor={doctor} clinicDate={state.clinicDate} taken={schedule.taken} visit={upcoming.find((v) => v.doctorId === doctor.id)} onChoose={choose} onCalendar={() => setPanel("calendar")} />
        <div className="others"><p>Also here</p>{doctors.filter((d) => d.id !== doctor.id).map((d) => <button key={d.id} className="chip" onClick={() => setLooking(d.id)}>{d.name}</button>)}</div>
      </Panel>
    </div>
  );
}

/** The doctor's room as a live 3D model. The page works the same without it. */
function Room({ rooms, doctor, day, taken }: { rooms: React.RefObject<Rooms | null>; doctor: Doctor; day: string; taken: Set<string> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const shown = useRef(false);

  useEffect(() => {
    let gone = false, watch: ResizeObserver | undefined;
    const look = (e: PointerEvent) => { const b = canvas.current?.getBoundingClientRect(); if (b) rooms.current?.pointer(gsap.utils.clamp(-1, 1, (e.clientX - b.left - b.width / 2) / (b.width / 2)), gsap.utils.clamp(-1, 1, (b.top + b.height / 2 - e.clientY) / (b.height / 2))); };
    import("./rooms.ts").then(({ createRooms }) => {
      if (gone || !canvas.current) return;
      rooms.current = createRooms(canvas.current);
      watch = new ResizeObserver(() => rooms.current?.resize());
      watch.observe(canvas.current);
      window.addEventListener("pointermove", look, { passive: true });
      setReady(true);
    }).catch((error) => console.warn("3D is not available:", error));
    return () => { gone = true; watch?.disconnect(); window.removeEventListener("pointermove", look); rooms.current?.dispose(); rooms.current = null; };
  }, [rooms]);

  useEffect(() => { if (ready) { rooms.current?.visit(doctor.id, shown.current); shown.current = true; } }, [ready, doctor.id, rooms]);
  useEffect(() => {
    if (!ready) return;
    const times = timesOn(doctor, day);
    rooms.current?.windows(doctor.id, times.length ? times.map((t) => taken.has(slotKey(doctor.id, `${day}T${t}`))) : null);
  }, [ready, doctor, day, taken, rooms]);

  return <>
    <canvas ref={canvas} className={ready ? "room-model ready" : "room-model"} role="img" aria-label={`A white model of ${doctor.name} in their room, with six windows behind them`} />
    <p className="room-note"><Pane lit /> Taken on {shortDate(day)}</p>
  </>;
}

function DoctorName({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(() => {
    if (calm()) return;
    const split = new SplitText(ref.current, { type: "chars", mask: "chars", charsClass: "word" });
    gsap.from(split.chars, { yPercent: 105, duration: 0.55, stagger: 0.018, ease: "power3.out" });
  }, { scope: ref });
  return <span ref={ref}>{name}</span>;
}

/** A light leaves the Confirm button and comes on in the window it just booked. */
function lightWindow(from: DOMRect, appointments: Appointment[], p: Proposal) {
  const saved = appointments.find((a) => a.status === "BOOKED" && a.doctorId === p.doctorId && a.start === p.newStart);
  const target = saved && document.querySelector<HTMLElement>(`[data-visit="${saved.id}"] .pane`);
  if (!target || calm()) return;
  const to = target.getBoundingClientRect();
  if (to.width === 0) return;
  const light = Object.assign(document.createElement("span"), { className: "pane lit travelling" });
  document.body.append(light);
  const a = { x: from.left + from.width / 2, y: from.top + from.height / 2 }, b = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
  target.classList.remove("lit");
  gsap.set(light, { xPercent: -50, yPercent: -50, ...a });
  gsap.timeline({ onComplete: () => light.remove() })
    .to(light, { duration: 0.75, ease: "power2.inOut", motionPath: { path: [a, { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 70 }, b], curviness: 1.2 } })
    .call(() => target.classList.add("lit"))
    .fromTo(target, { scale: 1.5 }, { scale: 1, duration: 0.45, ease: "back.out(2)" });
}

function Visit({ visit, doctor, onMeet }: { visit: Appointment; doctor: Doctor; onMeet: (id: number) => void }) {
  return (
    <li className="visit" data-visit={visit.id} data-flip-id={`visit-${visit.id}`}>
      <Pane lit />
      <div>
        <p className="visit-time">{timeOf(visit.start)}</p>
        <p className="visit-date">{longDate(dateOf(visit.start))}</p>
        <p className="visit-doctor"><button className="name-link" onClick={() => onMeet(doctor.id)}>{doctor.name}</button></p>
        {visit.reason && <p className="visit-reason">{visit.reason}</p>}
        <button className="link" onClick={() => downloadVisit(visit, doctor)}>Add to calendar<span className="sr-only">: {doctor.name}, {longDate(dateOf(visit.start))}</span></button>
      </div>
    </li>
  );
}

function DoctorSheet({ doctor, clinicDate, taken, visit, onChoose, onCalendar }: { doctor: Doctor; clinicDate: string; taken: Set<string>; visit?: Appointment; onChoose: (text: string, pick: Choice) => void; onCalendar: () => void }) {
  const free = useMemo(() => {
    const found: string[] = [];
    for (let i = 0; i < 21 && found.length < 4; i++) {
      const date = addDays(clinicDate, i), open = timesOn(doctor, date).map((t) => `${date}T${t}`).filter((s) => s > `${clinicDate}T09:00` && !taken.has(slotKey(doctor.id, s)));
      found.push(...open.slice(0, 2));
    }
    return found.slice(0, 4);
  }, [doctor, clinicDate, taken]);
  return (
    <div className="sheet-body">
      <p className="sheet-lead">{doctor.speciality}. Visits last 30 minutes, {doctor.opens} to {doctor.closes}.</p>
      <ul className="week">{[1, 2, 3, 4, 5].map((n) => <li key={n}><Pane lit={doctor.days.includes(n)} /><span>{WEEKDAYS[n].slice(0, 3)}</span><span className="sr-only">{doctor.days.includes(n) ? "working" : "not working"}</span></li>)}</ul>
      {visit && <p className="sheet-visit">Your visit: <strong>{longStart(visit.start)}</strong></p>}
      <h3>{visit ? "Move to one of the next free windows" : "Next free windows"}</h3>
      <ul className="chips">{free.map((s) => <li key={s}><button className="chip" onClick={() => onChoose(visit ? `Move my visit to ${longStart(s)}` : `Book ${doctor.name} on ${longStart(s)}`, visit ? { slot: s, doctor: doctor.id, visit: visit.id, action: "reschedule" } : { slot: s, doctor: doctor.id, action: "book" })}><Pane />{shortStart(s)}</button></li>)}</ul>
      <button className="button primary" onClick={onCalendar}>Open the calendar</button>
    </div>
  );
}

/** Speech to text with the browser's own recogniser. The request is sent when the patient stops talking; nothing is booked without a clear yes. */
function Voice({ busy, onStart, onWords, onDone }: { busy: boolean; onStart: () => void; onWords: (text: string) => void; onDone: (text: string) => void }) {
  const [able, setAble] = useState(false);
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState("");
  const ear = useRef<any>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => { const w = window as any; setAble(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition)); return () => { if (ear.current) ear.current.onend = null; ear.current?.abort(); }; }, []);
  if (!able) return null;
  const toggle = () => {
    if (on) return ear.current?.stop();
    onStart(); // stop talking before listening, or it would hear itself
    const w = window as any, r = new (w.SpeechRecognition ?? w.webkitSpeechRecognition)();
    let heard = "", failed = false;
    r.lang = "en-IN"; // writes both English and Urdu words in Latin letters
    r.interimResults = true;
    r.onresult = (e: any) => { heard = [...e.results].map((x: any) => x[0].transcript).join(" ").trim(); onWords(heard); };
    r.onerror = (e: any) => { failed = true; setProblem(e.error === "not-allowed" ? "Allow the microphone to speak your request." : e.error === "aborted" ? "" : "I couldn't hear that. Try again, or type it."); };
    r.onend = () => { setOn(false); if (heard && !failed) done.current(heard); };
    ear.current = r;
    setProblem(""); setOn(true);
    r.start();
  };
  return <>
    <button type="button" className={on ? "mic on" : "mic"} disabled={busy} onClick={toggle} aria-pressed={on} aria-label={on ? "Stop listening" : "Speak your request"}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>
    </button>
    <span className="mic-note" role="status">{on ? "Listening..." : problem}</span>
  </>;
}

function Welcome({ name, visit, onAsk, onCalendar }: { name: string; visit?: Appointment; onAsk: (t: string) => void; onCalendar: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (calm()) return;
    const split = new SplitText("h2", { type: "words", mask: "words", wordsClass: "word" });
    gsap.timeline().from(split.words, { yPercent: 110, duration: 0.7, stagger: 0.05, ease: "power3.out" }).from("p, li", { y: 22, autoAlpha: 0, duration: 0.45, stagger: 0.06, ease: "power2.out", clearProps: "all" }, 0.3);
  }, { scope: root });
  const ideas = visit
    ? ["I'm busy that day. What else is free?", "Move my appointment to Friday", "Parson busy hoon, Friday kar do"]
    : ["Is Dr. Nadia free tomorrow?", "Book me with the dentist on Friday at 4", "Mujhe Dr. Nadia se jumma ko milna hai"];
  return (
    <div className="welcome" ref={root}>
      <h2>{`Hello, ${name.split(" ")[0]}. What do you need?`}</h2>
      <p>Say it your way. I’ll check the windows and show you the details. Nothing changes until you confirm.</p>
      <ul>{ideas.map((i) => <li key={i}><button className="idea" onClick={() => onAsk(i)}>{i}</button></li>)}<li><button className="idea look" onClick={onCalendar}>Show me the calendar</button></li></ul>
    </div>
  );
}

type MessageProps = {
  message: ChatMessage; doctors: Doctor[]; last: boolean; busy: boolean; deciding: "confirm" | "decline" | null; onMeet: (id: number) => void;
  onPick: (c: Chip) => void; onDecide: (p: Proposal, d: "confirm" | "decline", from: HTMLElement) => void; onRetry: (t: string) => void;
  speaking: boolean; onListen?: () => void;
};

function Message({ message, doctors, last, busy, deciding, onMeet, onPick, onDecide, onRetry, speaking, onListen }: MessageProps) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => { if (last && root.current && !calm()) gsap.from(root.current.children, { y: 18, autoAlpha: 0, duration: 0.4, stagger: 0.07, ease: "power2.out", clearProps: "all" }); }, { scope: root });
  if (message.from === "patient") return <p className="bubble"><span className="sr-only">You: </span>{message.text}</p>;
  const { card } = message;
  return (
    <div className={`answer${card?.tone ? ` ${card.tone}` : ""}`} ref={root}>
      <p><span className="sr-only">Assistant: </span>{message.text}</p>
      {card?.simple && <p className="simple">The AI is not responding, so this was read in simple mode.</p>}
      {card?.tone === "emergency" && <a className="button danger" href="tel:1122">Call 1122</a>}
      {card?.proposal && <ProposalCard p={card.proposal} doctor={doctors.find((d) => d.id === card.proposal!.doctorId)!} busy={busy} deciding={deciding} onDecide={onDecide} onMeet={onMeet} />}
      {card?.retry && last && <button className="button quiet small" disabled={busy} onClick={() => onRetry(card.retry!)}>Try again</button>}
      {card?.chips && last && (
        <ul className="chips">
          {card.chips.map((c) => <li key={c.label}><button className={c.watch ? "chip watch" : "chip"} disabled={busy} onClick={() => onPick(c)}>{c.slot && <Pane />}{c.label}</button></li>)}
        </ul>
      )}
      <div className="after">
        {onListen && <button type="button" className={speaking ? "listen on" : "listen"} onClick={onListen}><span className="bars" aria-hidden="true"><i /><i /><i /></span>{speaking ? "Stop" : "Listen"}</button>}
        {card?.checks && (
          <details className="checks">
            <summary>What I checked</summary>
            <ol>{card.checks.map((c) => <li key={c.text} className={c.ok ? "ok" : "no"}><span className="sr-only">{c.ok ? "Passed: " : "Stopped here: "}</span>{c.text}</li>)}</ol>
          </details>
        )}
      </div>
    </div>
  );
}

const OUTCOME = { CONFIRMED: "Confirmed", DECLINED: "Cancelled by you. Nothing changed.", REPLACED: "Replaced by a newer request", FAILED: "Not saved" } as const;

function ProposalCard({ p, doctor, busy, deciding, onDecide, onMeet }: { p: Proposal; doctor: Doctor; busy: boolean; deciding: MessageProps["deciding"]; onDecide: MessageProps["onDecide"]; onMeet: (id: number) => void }) {
  const when = (start: string) => <><strong>{timeOf(start)}</strong><span>{longDate(dateOf(start))}</span></>;
  const open = p.status === "PENDING";
  const label = { BOOK: "Confirm booking", RESCHEDULE: "Confirm move", CANCEL: "Confirm cancellation" }[p.kind];
  const keep = p.kind === "CANCEL" ? "Keep my visit" : "Cancel";
  return (
    <div className={`proposal ${open ? "open" : "closed"}`} role="group" aria-label={`${label}: ${doctor.name}`}>
      <p className="proposal-doctor"><button className="name-link" onClick={() => onMeet(doctor.id)}>{doctor.name}</button><span>{doctor.speciality}</span></p>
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
