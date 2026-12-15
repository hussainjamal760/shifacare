"use client";
import { useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Checking, Pane } from "./parts.tsx";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const LINE = "I'm busy on Thursday. Move my visit to Friday, same time?";
const CHAPTERS = ["Ask", "Check", "Confirm", "Reception"];

/** A scripted replay of the real product, drawn with the app's own styles so it stays sharp and tiny. */
export default function Film({ thursday, friday }: { thursday: string; friday: string }) {
  const root = useRef<HTMLDivElement>(null);
  const film = useRef<gsap.core.Timeline | null>(null);
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [chapter, setChapter] = useState(0);

  useGSAP(() => {
    const q = gsap.utils.selector(root);
    const one = (s: string) => q(s)[0] as HTMLElement;
    const frame = one(".film-frame");
    const mm = gsap.matchMedia();

    // Positions are read when each step plays, so they are right at any screen size.
    const at = (s: string) => {
      const f = frame.getBoundingClientRect(), b = one(s).getBoundingClientRect(), k = f.width / frame.offsetWidth || 1;
      return { x: (b.left + b.width / 2 - f.left) / k, y: (b.top + b.height / 2 - f.top) / k };
    };
    const typed = one(".film-typed"), state = { n: 0 };
    const tl = gsap.timeline({ paused: true, defaults: { ease: "power2.out" }, onComplete: () => { setPlaying(false); setEnded(true); }, onUpdate: () => gsap.set(one(".film-progress"), { scaleX: tl.progress() }) });
    film.current = tl;

    gsap.set(q(".film-bubble, .film-steps, .film-card, .film-done, .film-desk, .film-light"), { autoAlpha: 0 });
    gsap.set(q(".film-visit .after"), { autoAlpha: 0 });

    tl.addLabel("c0")
      .call(() => setChapter(0), [], 0.01)
      .to(state, { n: LINE.length, duration: 2.2, ease: "none", onUpdate: () => { typed.textContent = LINE.slice(0, Math.round(state.n)); } }, 0.3)
      .to(q(".film-caret"), { opacity: 0, duration: 0.01 }, ">0.2")
      .to(q(".film-typed"), { opacity: 0, duration: 0.1 }, "<")
      .fromTo(q(".film-bubble"), { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.45 }, "<")
      .addLabel("c1").call(() => setChapter(1))
      .to(q(".film-steps"), { autoAlpha: 1, duration: 0.25 })
      .fromTo(q(".film-steps li"), { autoAlpha: 0, x: -10 }, { autoAlpha: 1, x: 0, duration: 0.3, stagger: 0.85 })
      .to(q(".film-steps"), { autoAlpha: 0, duration: 0.2 }, "+=0.7")
      .fromTo(q(".film-card"), { autoAlpha: 0, y: 30, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5 }, "<")
      .addLabel("c2").call(() => setChapter(2))
      .fromTo(q(".film-hand"), { autoAlpha: 0, x: () => frame.offsetWidth * 0.7, y: () => frame.offsetHeight * 0.95 }, { autoAlpha: 1, x: () => at(".film-confirm").x, y: () => at(".film-confirm").y, duration: 0.9, ease: "power2.inOut" }, "+=0.7")
      .to(q(".film-confirm, .film-hand"), { scale: 0.94, duration: 0.1, yoyo: true, repeat: 1 })
      .set(q(".film-light"), { autoAlpha: 1, x: () => at(".film-confirm").x, y: () => at(".film-confirm").y, xPercent: -50, yPercent: -50 })
      // The light leaves the button and flies to its window.
      .to(q(".film-light"), { x: () => at(".film-visit .pane").x, duration: 0.85, ease: "power1.inOut" })
      .to(q(".film-light"), { y: () => Math.min(at(".film-confirm").y, at(".film-visit .pane").y) - 50, duration: 0.38, ease: "power2.out" }, "<")
      .to(q(".film-light"), { y: () => at(".film-visit .pane").y, duration: 0.47, ease: "power2.in" }, ">")
      .to(q(".film-hand"), { autoAlpha: 0, duration: 0.3 }, "<-0.3")
      .to(q(".film-visit .before"), { autoAlpha: 0, y: -14, duration: 0.25 })
      .fromTo(q(".film-visit .after"), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.35 }, "<0.1")
      .set(q(".film-light"), { autoAlpha: 0 }, "<")
      .fromTo(q(".film-visit .pane"), { scale: 1.5 }, { scale: 1, duration: 0.6, ease: "back.out(2)" }, "<")
      .fromTo(q(".film-done"), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.35 }, "<0.1")
      .addLabel("c3", "+=1.1").call(() => setChapter(3), [], "c3")
      .fromTo(q(".film-desk"), { autoAlpha: 0, xPercent: 8 }, { autoAlpha: 1, xPercent: 0, duration: 0.6 }, "c3")
      .fromTo(q(".film-desk .row"), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, stagger: 0.12, duration: 0.3 }, "<0.3")
      .fromTo(q(".film-flash"), { scaleX: 0 }, { scaleX: 1, duration: 0.6 }, "+=0.2")
      .to({}, { duration: 1.6 });

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(".film-tilt", { rotateX: 32, scale: 0.78, y: 60 }, { rotateX: 0, scale: 1, y: 0, ease: "none", scrollTrigger: { trigger: root.current, start: "top 95%", end: "top 22%", scrub: 0.5 } });
      ScrollTrigger.create({
        trigger: root.current, start: "top 45%", end: "bottom 15%",
        // Pauses when scrolled away and carries on when back, unless the visitor paused it themselves.
        onToggle: (s) => {
          if (s.isActive && !stopped.current && tl.progress() < 1) { tl.play(); setPlaying(true); }
          if (!s.isActive && tl.progress() < 1) { tl.pause(); setPlaying(false); }
        },
      });
    });
    // With reduced motion nothing plays by itself; show the moment that matters instead.
    mm.add("(prefers-reduced-motion: reduce)", () => { tl.seek("c2"); setChapter(2); });
  }, { scope: root });

  const go = (label?: string) => {
    const tl = film.current;
    if (!tl) return;
    if (label) tl.play(label);
    else if (tl.progress() === 1) tl.restart();
    else if (playing) { stopped.current = true; tl.pause(); return setPlaying(false); }
    else tl.play();
    stopped.current = false;
    setPlaying(true); setEnded(false);
  };

  return (
    <div ref={root} className="film">
      <div className="film-stage"><div className="film-tilt">
        <div className="film-frame" role="img" aria-label="Product demo: a patient asks to move a visit from Thursday to Friday, the schedule is checked, the patient confirms, and reception sees the change.">
          <div className="film-app" aria-hidden="true">
            <div className="film-chat">
              <div className="film-log">
                <p className="bubble film-bubble">{LINE}</p>
                <div className="steps film-steps"><Checking /><ul><li className="past">Reading your request...</li><li className="now">Checking Dr. Nadia’s availability on {friday}...</li></ul></div>
                <div className="proposal open film-card">
                  <p className="proposal-doctor">Dr. Nadia Rehman<span>General Physician</span></p>
                  <dl><div className="old"><dt>Now</dt><dd><strong>11:00</strong><span>{thursday}</span></dd></div><div className="new"><dt>Move to</dt><dd><strong>11:00</strong><span>{friday}</span></dd></div></dl>
                  <div className="proposal-actions"><span className="button quiet">Cancel</span><span className="button confirm film-confirm">Confirm move</span></div>
                </div>
                <p className="film-done">Moved. You will now see Dr. Nadia on {friday} at 11:00.</p>
              </div>
              <div className="film-input"><span className="film-typed" /><i className="film-caret" /></div>
            </div>
            <div className="film-side">
              <p className="film-title">My appointments</p>
              <div className="visit film-visit"><Pane lit /><div><p className="visit-time">11:00</p><div className="film-swap"><p className="before">{thursday}</p><p className="after">{friday}</p></div><p className="muted">Dr. Nadia Rehman</p></div></div>
            </div>
            <div className="film-desk">
              <p className="film-title">Reception</p>
              <div className="row"><strong>Usama Tariq</strong><span>Dr. Kashif</span><span>16:00</span><em>No changes</em></div>
              <div className="row"><strong>Rabia Anwar</strong><span>Dr. Amna</span><span>11:00</span><em>No changes</em></div>
              <div className="row hot"><i className="film-flash" /><strong>Bilal Hassan</strong><span>Dr. Nadia</span><span>11:00</span><em>Moved from {thursday} by patient</em></div>
            </div>
            <span className="pane lit film-light" />
            <svg className="film-hand" viewBox="0 0 24 24" width="30" height="30"><path d="M5 2l14 11-6.5 1L9 21z" fill="#fff" stroke="#000" strokeWidth="1.4" strokeLinejoin="round" /></svg>
          </div>
        </div>
      </div></div>
      <div className="film-controls">
        <button className="button quiet" onClick={() => go()}>{ended ? "Play again" : playing ? "Pause" : "Play demo"}</button>
        <div className="film-chapters">{CHAPTERS.map((c, i) => <button key={c} aria-current={i === chapter ? "step" : undefined} onClick={() => go(`c${i}`)}>{c}</button>)}</div>
        <div className="film-track" aria-hidden="true"><div className="film-progress" /></div>
      </div>
    </div>
  );
}
