"use client";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import type Lenis from "lenis";

/** A tall leaf that slides in from the side, over the model. */
export default function Panel({ open, title, light = false, onClose, pause, children }: { open: boolean; title: string; light?: boolean; onClose: () => void; pause?: React.RefObject<Lenis | null>; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!open && el.open) return leave();
    if (!open || el.open) return;
    el.showModal();
    pause?.current?.stop();
    el.scrollTop = 0;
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
      onCancel={(e) => { e.preventDefault(); leave(); }} onClose={() => { pause?.current?.start(); onClose(); }} onClick={(e) => { if (e.target === ref.current) leave(); }}>
      <div className="panel-body">
        <button className="panel-close" onClick={leave} aria-label="Close"><i aria-hidden="true" /></button>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
