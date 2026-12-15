"use client";
import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import type { Doctor } from "@/lib/types.ts";
import { WEEKDAYS, addDays, shortLong, longDate, upcomingWeekday } from "@/lib/dates.ts";
import Clock, { BALL_PATH } from "./Clock.tsx";
import LoginCard from "./LoginCard.tsx";
import { Brand, ClinicDate, Pen, Socket } from "./parts.tsx";

gsap.registerPlugin(useGSAP, MotionPathPlugin, ScrollTrigger, SplitText);

const STORY = [
  { title: "A bowl takes half an hour to sink", then: "Inside the elephant, a bowl with a small hole slowly fills with water. When it sinks, half an hour has passed.", now: "Every visit here is one half-hour slot. You always know when it starts and when it ends." },
  { title: "One ball drops", then: "The sinking bowl releases a single ball. It falls to the serpent, which tips and sets it down.", now: "One slot goes to one patient. If someone has it, you hear so at once and see the nearest free times." },
  { title: "A scribe marks the time", then: "A seated scribe turns through it all, his pen showing the minutes gone by.", now: "Every booking, move and cancellation is written down, so reception always sees what changed." },
];

/** The half-hour cycle, shared by the hero and the scroll story. */
function cycle(part: (name: string) => Element | null, at: gsap.core.Timeline, t: { sink: number; drop: number; write: number }) {
  return {
    sink: () => at.to(part("bowl"), { y: 44, rotation: 4, transformOrigin: "50% 50%", duration: t.sink, ease: "power1.in" }),
    drop: () => at
      .to(part("ball"), { motionPath: { path: BALL_PATH, start: 0, end: 0.36 }, duration: t.drop * 0.35, ease: "power2.in" })
      .to(part("serpent"), { rotation: 82, svgOrigin: "334 306", duration: t.drop * 0.5, ease: "power1.inOut" }, ">-0.02")
      .to(part("ball"), { motionPath: { path: BALL_PATH, start: 0.36, end: 1 }, duration: t.drop * 0.5, ease: "power1.in" }, "<")
      .to(part("mallet"), { rotation: 28, svgOrigin: "470 386", duration: t.drop * 0.12, yoyo: true, repeat: 1, ease: "power2.in" }, ">")
      .to(part("serpent"), { rotation: 0, svgOrigin: "334 306", duration: t.drop * 0.3, ease: "power1.out" }, "<"),
    write: () => at.to(part("pen"), { rotation: 62, svgOrigin: "258 350", duration: t.write, ease: "none" }),
  };
}

export default function Home({ clinicDate, doctors, signedIn }: { clinicDate: string; doctors: Doctor[]; signedIn: { name: string; to: string } | null }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP((_, contextSafe) => {
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const lenis = new Lenis({ lerp: 0.12 });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      // Hero: half an hour in under five seconds. The login form is usable from the first frame.
      const hero = (name: string) => document.querySelector(`.hero [data-part="${name}"]`);
      const split = new SplitText(".hero h1", { type: "lines", mask: "lines" });
      const intro = gsap.timeline();
      intro.from(split.lines, { yPercent: 105, duration: 0.8, stagger: 0.1, ease: "power3.out" }, 0);
      intro.set(hero("pen"), { rotation: -62, svgOrigin: "258 350" }, 0);
      const c = cycle(hero, intro, { sink: 1.5, drop: 1.3, write: 1.5 });
      c.sink();
      intro.to(hero("pen"), { rotation: 62, svgOrigin: "258 350", duration: 1.5, ease: "none" }, "<");
      c.drop();
      intro.to(hero("bird"), { rotation: -14, svgOrigin: "300 60", duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut" }, "-=0.5");
      intro.to(hero("bowl"), { y: 0, rotation: 0, duration: 0.7, ease: "power2.out" }, "<");

      // The example plays through once when it comes into view.
      const example = gsap.timeline({ scrollTrigger: { trigger: ".example-chat", start: "top 70%", once: true } });
      example.from(".example-chat > *", { autoAlpha: 0, y: 14, duration: 0.4, stagger: 0.7, ease: "power2.out" });

      return () => { gsap.ticker.remove(tick); lenis.destroy(); split.revert(); };
    });

    // Scrolling turns the machine. Pinned only where there is room for picture and text together.
    mm.add("(prefers-reduced-motion: no-preference) and (min-width: 1001px) and (min-height: 560px), (prefers-reduced-motion: no-preference) and (min-height: 780px)", () => {
      const story = (name: string) => document.querySelector(`.story [data-part="${name}"]`);
      const panels = gsap.utils.toArray<HTMLElement>(".story-step");
      document.querySelector(".story")!.classList.add("pinned");
      gsap.set(panels.slice(1), { autoAlpha: 0, y: 40 });
      gsap.set(story("pen"), { rotation: -62, svgOrigin: "258 350" });
      const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: ".story", start: "top top", end: "+=2600", pin: ".story-stage", scrub: 0.4 } });
      const c = cycle(story, tl, { sink: 1, drop: 1, write: 1 });
      const turn = (i: number) => {
        tl.to(panels[i], { autoAlpha: 0, y: -40, duration: 0.25 }, "+=0.15");
        tl.to(panels[i + 1], { autoAlpha: 1, y: 0, duration: 0.25 });
      };
      // The view moves in on the part being described. It grows from the right-hand edge, away from
      // the text, and stays full size on narrow screens where the text sits underneath.
      const wide = window.innerWidth > 1000;
      const look = (y: number) => ({ scale: wide ? 1.3 : 1, y: wide ? y : 0, svgOrigin: "625 350", duration: 0.35 });
      tl.to(story("scene"), look(-70), 0);
      c.sink();
      turn(0);
      tl.to(story("scene"), look(110), "<");
      c.drop();
      turn(1);
      tl.to(story("scene"), look(40), "<");
      c.write();
      tl.to(story("scene"), { scale: 1, y: 0, svgOrigin: "625 350", duration: 0.35 }, "+=0.1");
      return () => document.querySelector(".story")?.classList.remove("pinned");
    });

    // Pointer details: the bird looks toward the pointer, the main button leans to it.
    mm.add("(prefers-reduced-motion: no-preference) and (pointer: fine)", () => {
      const bird = document.querySelector('.hero [data-part="bird"]')!;
      const button = document.querySelector<HTMLElement>(".hero .magnetic");
      const move = contextSafe!((e: PointerEvent) => {
        const box = bird.getBoundingClientRect();
        gsap.to(bird, { scaleX: e.clientX < box.left + box.width / 2 ? -1 : 1, svgOrigin: "300 60", duration: 0.35, overwrite: "auto" });
        if (!button) return;
        const b = button.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
        const near = Math.abs(dx) < b.width / 2 + 40 && Math.abs(dy) < b.height / 2 + 40;
        gsap.to(button, { x: near ? dx * 0.06 : 0, y: near ? dy * 0.18 : 0, duration: 0.3, overwrite: "auto" });
      });
      window.addEventListener("pointermove", move as EventListener);
      return () => window.removeEventListener("pointermove", move as EventListener);
    });
  }, { scope: root });

  const friday = upcomingWeekday(clinicDate, 5);
  const busyDay = addDays(friday, -1);

  return (
    <div ref={root} className="home">
      <header className="home-header"><Brand /><ClinicDate date={clinicDate} /></header>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <h1>Your visit, on the half hour.</h1>
            <p className="lead">Tell the clinic what you need in your own words, in English or Roman Urdu. See exactly what will change. Nothing moves until you confirm.</p>
            <LoginCard signedIn={signedIn} />
          </div>
          <Clock className="hero-clock" />
        </section>

        <section className="story" aria-labelledby="story-title">
          <div className="story-stage">
            <Clock className="story-clock" title="The same clock, showing the bowl, the ball and the scribe" />
            <div className="story-text">
              <h2 id="story-title">In 1206, an engineer described a clock that came to life every half hour.</h2>
              <p className="story-credit">Ismail al-Jazari’s elephant clock. We run on the same beat.</p>
              <div className="story-steps">
                {STORY.map((s) => <article className="story-step" key={s.title}><h3>{s.title}</h3><p>{s.then}</p><p className="story-now">{s.now}</p></article>)}
              </div>
            </div>
          </div>
        </section>

        <section className="example" aria-labelledby="example-title">
          <div>
            <h2 id="example-title">Say it. Check it. Confirm it.</h2>
            <p>The assistant works out what you mean. The clinic’s own schedule decides what is possible. You make the final call.</p>
            <p className="muted">This is an example, not a live chat.</p>
          </div>
          <div className="example-chat">
            <p className="bubble">I’m busy {WEEKDAYS[4]}. Can we move my appointment to Friday, same time?</p>
            <div className="steps"><Pen /><ul><li className="now">Checking Dr. Nadia’s availability on {shortLong(friday)}...</li></ul></div>
            <div className="proposal">
              <p className="proposal-doctor">Dr. Nadia Rehman<span>General Physician</span></p>
              <dl>
                <div className="old"><dt>Now</dt><dd><strong>11:00</strong><span>{longDate(busyDay)}</span></dd></div>
                <div className="new"><dt>Move to</dt><dd><strong>11:00</strong><span>{longDate(friday)}</span></dd></div>
              </dl>
              <p className="outcome confirmed">Moved only after the patient confirms</p>
            </div>
          </div>
        </section>

        {doctors.length > 0 && (
          <section className="doctors" aria-labelledby="doctors-title">
            <h2 id="doctors-title">Doctors and hours</h2>
            <table>
              <thead><tr><th scope="col">Doctor</th>{[1, 2, 3, 4, 5].map((d) => <th scope="col" key={d}><span className="long">{WEEKDAYS[d]}</span><span className="short" aria-hidden="true">{WEEKDAYS[d].slice(0, 3)}</span></th>)}<th scope="col">Hours</th></tr></thead>
              <tbody>
                {doctors.map((d) => (
                  <tr key={d.id}>
                    <th scope="row">{d.name}<span>{d.speciality}</span></th>
                    {[1, 2, 3, 4, 5].map((n) => <td key={n}>{d.days.includes(n) ? <><Socket /><span className="sr-only">Working</span></> : <span className="off"><span className="sr-only">Not working</span></span>}</td>)}
                    <td className="hours">{d.opens} to {d.closes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">Visits last 30 minutes. The clinic is closed on Saturday and Sunday.</p>
          </section>
        )}
      </main>
      <footer className="home-footer">
        <p className="footer-line">Ready when you are.</p>
        <a className="button light" href="#login">Go to login</a>
        <p>ShifaCare Family Clinic, Islamabad, is a fictional clinic made for a hackathon. In a real emergency in Pakistan, call 1122.</p>
      </footer>
    </div>
  );
}
