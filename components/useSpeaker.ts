"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/types.ts";
import { pickVoice, spoken } from "@/lib/speech.ts";

const KEY = "read-aloud";

/** Reads answers aloud with the device's own voices. Nothing is sent to a speech service by this app. */
export function useSpeaker(messages: ChatMessage[]) {
  const [able, setAble] = useState(false);
  const [always, setAlwaysState] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const seen = useRef(messages.at(-1)?.id ?? 0); // the history on screen at the start is not read out
  const answerAloud = useRef(false);
  const turn = useRef(0);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    setAble(true);
    window.speechSynthesis.getVoices(); // some browsers load voices only once asked
    try { setAlwaysState(localStorage.getItem(KEY) === "on"); } catch { /* private browsing */ }
    return () => window.speechSynthesis.cancel();
  }, []);

  const hush = useCallback(() => {
    turn.current++;
    setSpeaking(null);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const say = useCallback((message: ChatMessage) => {
    if (!("speechSynthesis" in window)) return;
    hush();
    const mine = turn.current, { lang, lines } = spoken(message), voice = pickVoice(window.speechSynthesis.getVoices(), lang);
    const end = () => { if (turn.current === mine) setSpeaking(null); };
    lines.forEach((line, i) => {
      const u = new SpeechSynthesisUtterance(line);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? (lang === "ur" ? "hi-IN" : "en-GB");
      u.rate = 0.95;
      if (i === lines.length - 1) u.onend = end;
      u.onerror = end;
      window.speechSynthesis.speak(u);
    });
    setSpeaking(message.id);
  }, [hush]);

  useEffect(() => {
    const last = messages.at(-1);
    if (!last || last.id === seen.current) return;
    seen.current = last.id;
    if (last.from !== "assistant" || !(always || answerAloud.current)) return;
    answerAloud.current = false;
    say(last);
  }, [messages, always, say]);

  /** Phones allow speech only after a tap, so the tap that starts listening also unlocks speaking. */
  const unlock = () => { if ("speechSynthesis" in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance("")); };
  const setAlways = (on: boolean) => {
    setAlwaysState(on);
    try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private browsing */ }
    if (on) unlock(); else hush();
  };
  return { able, always, setAlways, speaking, say, hush, unlock, answerAloud };
}
