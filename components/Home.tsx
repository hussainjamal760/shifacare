"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import type { Doctor } from "@/lib/types.ts";
import { SLOT_MINUTES, WEEKDAYS, addDays, longDate, shortDate, shortLong, toMinutes, toTime, upcomingWeekday, weekday } from "@/lib/dates.ts";
import type { ClinicScene } from "./scene.ts";
import Film from "./Film.tsx";
import LoginCard from "./LoginCard.tsx";
import { Brand, ClinicDate, Pane } from "./parts.tsx";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

type Props = { clinicDate: string; days: string[]; doctors: Doctor[]; taken: string[]; signedIn: { name: string; to: string } | null };

const YEARS = [
  { year: "1025", text: "Around this year Ibn Sina finishes the Canon of Medicine. Doctors learn from it for centuries." },
  { year: "1154", text: "Nur al-Din’s hospital opens in Damascus, its rooms set around an open courtyard." },
  { year: "1284", text: "Sultan Qalawun, once a patient in Damascus, builds a great hospital of his own in Cairo." },
  { year: "2026", text: "ShifaCare opens its windows in Islamabad. One for every half hour." },
];

/** When each part of the journey is on screen, as a share of the scroll. */
const AT = { through: 0.13, years: [0.15, 0.49], floors: [0.53, 0.69], windows: [0.73, 0.89], court: [0.93, 1.01] } as const;

type PanelName = "login" | "doctors";

export default function Home({ clinicDate, days, doctors, taken, signedIn }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ClinicScene | null>(null);
  const lenis = useRef<Lenis | null>(null);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [opened, setOpened] = useState(0);
  // Open on a day that has something to see.
  const [day, setDay] = useState(() => days.find((d) => taken.some((t) => t.includes(d))) ?? days[0]);
  const busy = useMemo(() => new Set(taken), [taken]);

  const timesOn = useCallback((date: string) => Object.fromEntries(doctors.filter((d) => d.days.includes(weekday(date))).map((d) => {
    const times: string[] = [];
    for (let m = toMinutes(d.opens); m < toMinutes(d.closes); m += SLOT_MINUTES) times.push(toTime(m));
    return [d.id, times];
  })), [doctors]);

  const shown = useRef(false);
  useEffect(() => { if (opened === 100) { scene.current?.show(busy, day, timesOn(day), shown.current); shown.current = true; } }, [day, busy, timesOn, opened]);

  // The model loads after the words are on screen, then the shutters open on it.
  useEffect(() => {
    let gone = false;
    const count = { n: 0 };
    const creep = gsap.to(count, { n: 88, duration: 5, ease: "power2.out", onUpdate: () => setOpened(Math.min(99, Math.round(count.n))) });
    const failed = setTimeout(() => setOpened(100), 12_000);
    Promise.all([import("./scene.ts"), document.fonts.ready]).then(([{ createScene }]) => {
      if (gone || !canvas.current) return;
      try { scene.current = createScene(canvas.current); } catch (error) { console.warn("3D is not available:", error); document.documentElement.classList.add("no-3d"); }
      creep.kill();
      gsap.to(count, { n: 100, duration: 0.5, onUpdate: () => setOpened(Math.round(count.n)) });
    });
    return () => { gone = true; clearTimeout(failed); creep.kill(); scene.current?.dispose(); scene.current = null; };
  }, []);

  useGSAP((_, contextSafe) => {
    const $ = <T extends Element = HTMLElement>(s: string) => root.current!.querySelector<T>(s)!;
    const $$ = (s: string) => gsap.utils.toArray<HTMLElement>(s, root.current!);
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const journey = $(".journey"), stage = $(".stage"), hole = $<SVGPathElement>(".hole"), shutters = $<SVGPathElement>(".shutters"), clip = $<SVGPathElement>("#opening path"), words = $(".intro-words"), gap = $(".gap");
      journey.classList.add("live");
      const smooth = new Lenis({ lerp: 0.09 });
      lenis.current = smooth;
      smooth.on("scroll", ScrollTrigger.update);
      const raf = (t: number) => smooth.raf(t * 1000);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);

      const split = new SplitText(".intro-words .w", { type: "words,chars" });
      gsap.from(split.chars, { yPercent: 60, autoAlpha: 0, duration: 0.8, stagger: 0.018, ease: "power3.out" });

      // ----- The window in the headline is a real opening onto the model -----
      const view = { w: 0, h: 0, x: 0, y: 0, gw: 0, gh: 0 };
      const measure = () => {
        const s = stage.getBoundingClientRect(), was = words.style.transform;
        words.style.transform = "none";
        const g = gap.getBoundingClientRect();
        words.style.transform = was;
        Object.assign(view, { w: s.width, h: s.height, x: g.left - s.left + g.width / 2, y: g.top - s.top + g.height / 2, gw: g.width, gh: g.height });
        scene.current?.focus(view.x, view.y);
        words.style.transformOrigin = `${view.x - words.offsetLeft}px ${view.y - words.offsetTop}px`;
      };
      const door = { open: 0 };
      let p = 0, drawn = "";
      const arch = (x: number, y: number, w: number, h: number) => {
        const l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2, s = t + Math.min(w * 0.55, h * 0.66), q = t + (s - t) * 0.16;
        return `M${l} ${b}V${s}Q${l} ${q} ${x} ${t}Q${r} ${q} ${r} ${s}V${b}Z`;
      };
      const draw = () => {
        const z = gsap.utils.clamp(0, 1, p / AT.through), k = Math.exp(Math.pow(z, 1.15) * Math.log(64));
        const key = `${k.toFixed(3)} ${door.open.toFixed(3)} ${view.x | 0} ${view.gw | 0} ${view.w}`;
        if (key === drawn) return;
        drawn = key;
        stage.classList.toggle("inside", z >= 1);
        if (z >= 1) return;
        const w = view.gw * k, h = view.gh * k, opening = arch(view.x, view.y, w, h);
        hole.setAttribute("d", `M-2 -2H${view.w + 2}V${view.h + 2}H-2Z${opening}`);
        clip.setAttribute("d", opening);
        const leaf = (w / 2) * (1 - door.open);
        shutters.setAttribute("d", leaf < 0.5 ? "" : `M${view.x - w / 2 - 1} ${view.y - h / 2 - 1}h${leaf + 1}v${h + 2}h${-leaf - 1}z M${view.x + w / 2 + 1} ${view.y - h / 2 - 1}h${-leaf - 1}v${h + 2}h${leaf + 1}z`);
        gsap.set(words, { scale: k, autoAlpha: k > 34 ? 0 : 1 });
        gsap.set(".intro-foot", { autoAlpha: 1 - z * 6 });
      };
      measure();
      document.fonts.ready.then(measure);

      // ----- Everything that depends on the scroll is worked out in one place -----
      const years = $$(".year"), track = $(".years-track"), spots = $$(".spot");
      const part = (from: number, to: number) => gsap.utils.clamp(0, 1, gsap.utils.mapRange(from, from + 0.025, 0, 1, p)) * gsap.utils.clamp(0, 1, gsap.utils.mapRange(to - 0.025, to, 1, 0, p));
      const fade = (el: HTMLElement, v: number) => gsap.set(el, { autoAlpha: v, y: (1 - v) * 26 });
      const layout = () => {
        scene.current?.progress(p);
        const [y0, y1] = AT.years, t = gsap.utils.clamp(0, years.length - 1, ((p - y0 - 0.02) / (y1 - y0 - 0.04)) * years.length - 0.5);
        fade($(".years"), part(y0, y1));
        gsap.set(track, { y: -t * years[0].offsetHeight });
        years.forEach((el, i) => gsap.set(el, { opacity: gsap.utils.clamp(0.14, 1, 1.15 - Math.abs(i - t) * 1.1) }));
        fade($(".step.floors"), part(...AT.floors)); fade($(".step.windows"), part(...AT.windows)); fade($(".step.court"), gsap.utils.clamp(0, 1, (p - AT.court[0]) / 0.03));
      };
      const st = ScrollTrigger.create({ trigger: journey, start: "top top", end: "bottom bottom", scrub: true, onUpdate: (s) => { p = s.progress; layout(); }, onRefresh: (s) => { p = s.progress; drawn = ""; measure(); scene.current?.resize(); layout(); } });
      layout();

      const frame = () => {
        draw();
        const on = scene.current ? part(...AT.floors) : 0;
        for (const el of spots) {
          const at = on ? scene.current!.place(el.dataset.at as "door") : null;
          gsap.set(el, at?.visible ? { x: at.x, y: at.y, xPercent: el.dataset.at === "door" ? -50 : -100, autoAlpha: on } : { autoAlpha: 0 });
        }
      };
      gsap.ticker.add(frame);
      const open = contextSafe!(() => { measure(); gsap.to(door, { open: 1, duration: 1.1, ease: "power3.inOut" }); });
      root.current!.addEventListener("ready", open);
      const look = contextSafe!((e: PointerEvent) => scene.current?.pointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)) as unknown as EventListener;
      window.addEventListener("pointermove", look, { passive: true });

      // ----- Below the model -----
      $$(".rise").forEach((el) => {
        const t = new SplitText(el, { type: "words", mask: "words", wordsClass: "word" });
        gsap.from(t.words, { yPercent: 110, duration: 0.8, stagger: 0.05, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 84%", once: true } });
      });

      // The journey has just become several screens tall, so everything below it has moved.
      ScrollTrigger.sort();
      ScrollTrigger.refresh();

      return () => {
        st.kill(); split.revert(); smooth.destroy(); lenis.current = null;
        gsap.ticker.remove(raf); gsap.ticker.remove(frame);
        root.current?.removeEventListener("ready", open);
        window.removeEventListener("pointermove", look);
        journey.classList.remove("live");
      };
    });
  }, { scope: root });

  useEffect(() => {
    if (opened !== 100) return;
    root.current?.dispatchEvent(new Event("ready"));
    // Without the journey (reduced motion) the model simply faces the visitor.
    if (!lenis.current) { scene.current?.resize(); scene.current?.progress(0.66); }
  }, [opened]);

  const friday = upcomingWeekday(clinicDate, 5);
  const free = doctors.reduce((n, d) => n + (timesOn(day)[d.id]?.filter((t) => !busy.has(`${d.id} ${day}T${t}`)).length ?? 0), 0);

  return (
    <div ref={root} className="home">
      <header className="home-header"><Brand /><ClinicDate date={clinicDate} /></header>

      <nav className="tabs" aria-label="Clinic">
        <button className="tab accent" onClick={() => setPanel("login")}><span>Log in</span><i aria-hidden="true" /></button>
        <button className="tab" onClick={() => setPanel("doctors")}><span>Doctors and hours</span><i aria-hidden="true" /></button>
      </nav>

      <main>
        <section className="journey" aria-label="A visit to the clinic">
          <div className="stage">
            <canvas ref={canvas} className="model" role="img" aria-label="A white model of a city. In its middle stands the clinic: a tall blue-tiled arch and dome, with three floors of six arched windows around it." />
            <div className="intro">
              <svg className="sheet" aria-hidden="true"><path className="hole" fillRule="evenodd" d="M0 0H9999V9999H0Z" /><clipPath id="opening"><path /></clipPath><path className="shutters" clipPath="url(#opening)" /></svg>
              <h1 className="intro-words" aria-label="Every visit has its own window."><span aria-hidden="true"><span className="w">Every visit has</span><br /><span className="w">its own wi</span><span className="gap" /><span className="w">dow</span></span></h1>
              <div className="intro-foot">
                <p>Book, move or cancel a clinic visit in your own words, in English or Roman Urdu. Nothing changes until you confirm.</p>
                <p className="opening" role="status">{opened < 100 ? `Opening the shutters ${opened}%` : "Scroll to step through"}</p>
              </div>
            </div>

            <div className="years" aria-label="A short history"><div className="years-track">{YEARS.map((y) => <div className="year" key={y.year}><h2>{y.year}</h2><p>{y.text}</p></div>)}</div></div>

            <div className="step floors">
              <h2>One floor for each doctor. One window for each half hour.</h2>
              <p>Hospitals like the one in Damascus gave every need its own room. We give every visit its own time.</p>
            </div>
            <div className="spots">
              {doctors.map((d) => <button key={d.id} className="spot" data-at={`floor${d.id}`} onClick={() => setPanel("doctors")}>{d.shortName}, {d.speciality.toLowerCase()}<i aria-hidden="true" /></button>)}
              <button className="spot" data-at="door" onClick={() => setPanel("login")}>Come in<i aria-hidden="true" /></button>
            </div>

            <div className="step windows">
              <h2>A lit window is taken.</h2>
              <p>This is the clinic’s real schedule for <strong>{longDate(day)}</strong>. {free} windows are still free. Two people can never share one.</p>
              <div className="days" role="group" aria-label="Choose a day">{days.map((d) => <button key={d} aria-pressed={d === day} onClick={() => setDay(d)}>{shortDate(d)}</button>)}</div>
              <p className="legend"><Pane lit /> Taken <Pane /> Free <span className="pane shut" aria-hidden="true" /> Doctor not in</p>
            </div>

            <div className="step court">
              <h2>Come in and ask.</h2>
              <p>Tell the assistant what you need. It checks the windows and shows you the change before anything moves.</p>
              <button className="button primary" onClick={() => setPanel("login")}>Log in</button>
            </div>
          </div>
        </section>

        <section className="demo-section" aria-labelledby="demo-title">
          <h2 id="demo-title" className="rise">Watch one visit change windows</h2>
          <p>You say it your way. The clinic’s own schedule decides what is possible. You make the final call.</p>
          <Film thursday={shortLong(addDays(friday, -1))} friday={shortLong(friday)} />
        </section>
      </main>

      <footer className="home-footer">
        <p className="rise footer-line">Your window is waiting.</p>
        <button className="button primary" onClick={() => setPanel("login")}>Log in</button>
        <p className="small-print">ShifaCare Family Clinic, Islamabad, is a fictional clinic made for a hackathon. In a real emergency in Pakistan, call 1122.</p>
      </footer>

      <Panel open={panel === "login"} title="Come in" onClose={() => setPanel(null)} pause={lenis}><LoginCard signedIn={signedIn} /></Panel>
      <Panel open={panel === "doctors"} title="Doctors and hours" onClose={() => setPanel(null)} pause={lenis} light>
        {doctors.length ? (
          <ul className="doctor-list">{doctors.map((d) => (
            <li key={d.id}><h3>{d.name}</h3><p>{d.speciality}</p><p>{d.opens} to {d.closes}</p>
              <ul className="week">{[1, 2, 3, 4, 5].map((n) => <li key={n}><Pane lit={d.days.includes(n)} /><span>{WEEKDAYS[n].slice(0, 3)}</span><span className="sr-only">{d.days.includes(n) ? "working" : "not working"}</span></li>)}</ul>
            </li>))}</ul>
        ) : <p>The schedule can’t be reached right now. Try again in a moment.</p>}
        <p className="muted">Visits last 30 minutes. The clinic is closed on Saturday and Sunday.</p>
      </Panel>
    </div>
  );
}

/** A tall leaf that slides in from the side, over the model. */
function Panel({ open, title, light = false, onClose, pause, children }: { open: boolean; title: string; light?: boolean; onClose: () => void; pause: React.RefObject<Lenis | null>; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!open || el.open) return;
    el.showModal();
    pause.current?.stop();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches, side = window.innerWidth > 760;
    if (!calm) {
      gsap.fromTo(el, side ? { xPercent: 100, yPercent: 0 } : { yPercent: 100, xPercent: 0 }, { xPercent: 0, yPercent: 0, duration: 0.65, ease: "power4.out" });
      gsap.from(el.querySelectorAll(".panel-body > *"), { y: 34, autoAlpha: 0, duration: 0.5, stagger: 0.06, delay: 0.15, ease: "power2.out", clearProps: "all" });
    }
  }, [open, pause]);
  const leave = () => {
    const el = ref.current!;
    const done = () => { el.close(); gsap.set(el, { clearProps: "transform" }); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    gsap.to(el, { ...(window.innerWidth > 760 ? { xPercent: 100 } : { yPercent: 100 }), duration: 0.35, ease: "power3.in", onComplete: done });
  };
  return (
    <dialog ref={ref} className={light ? "panel light" : "panel"} aria-label={title} data-lenis-prevent
      onCancel={(e) => { e.preventDefault(); leave(); }} onClose={() => { pause.current?.start(); onClose(); }} onClick={(e) => { if (e.target === ref.current) leave(); }}>
      <div className="panel-body">
        <button className="panel-close" onClick={leave} aria-label="Close"><i aria-hidden="true" /></button>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
