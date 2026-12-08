"use client";
import { useEffect, useRef, useState } from "react";
import { lockScroll } from "@/lib/scroll";

const MIN_MS = 1100;   // long enough for the stones to land, short enough not to be in the way
const MAX_MS = 12000;  // never trap anyone behind a stalled download
const LETTERS = ["C", "A", "I", "R", "N"];
const STAGGER = 150; // ms between letters, at the fastest


// The exit, in ms from the moment loading finishes (a circular reveal):
// 0–350      the mark and counter fade out
// 150–650    a faint disc swells from the centre
// 550–1500   a hole opens inside the disc and widens until the hero fills the screen
const EXIT = { disc: [150, 650], hole: [550, 1500] } as const;
// Set once the intro has played. A module survives client-side navigation, so coming back to the
// landing page from /app (the model already downloaded) skips the intro; a full reload plays it again.
let played = false;

const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const outCubic = (t: number) => 1 - (1 - t) ** 3;
const span = (t: number, [a, b]: readonly [number, number]) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/**
 * Covers the page until the hero (model, fonts, first frame) and the rest of the page have loaded,
 * dropping CAIRN in from the top one letter at a time (each waits for its share of the load), then
 * opens a circle from the centre onto the hero.
 * Scrolling is held until it's gone.
 */
export function Intro({ progress }: { progress: React.RefObject<number> }) {
  const [shown, setShown] = useState(0);
  const [phase, setPhase] = useState<"loading" | "leaving" | "gone">(() => (played ? "gone" : "loading"));
  const pageLoaded = useRef(false);
  const cover = useRef<HTMLDivElement>(null);
  const disc = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (played) return;
    lockScroll(true);
    const start = performance.now();
    const onLoad = () => { pageLoaded.current = true; };
    if (document.readyState === "complete") onLoad(); else window.addEventListener("load", onLoad, { once: true });
    let v = 0, raf = 0, lastLanded = -1;
    const tick = (now: number) => {
      const elapsed = now - start;
      const goal = elapsed > MAX_MS ? 1 : Math.min(progress.current * 0.9 + (pageLoaded.current ? 0.1 : 0), 1);
      // Ease toward what has actually loaded; never run ahead of it.
      v += (goal - v) * 0.08;
      if (goal - v < 0.002) v = goal;
      // Letter i may fall once loading passes i/5 and its turn in the stagger has come.
      const s = Math.min(v * LETTERS.length + 1, elapsed / STAGGER + 1);
      setShown(Math.floor(s)); // re-renders only when another letter is due
      if (s >= LETTERS.length && lastLanded < 0) lastLanded = now;
      // Leave once everything has loaded and the last letter has had time to land.
      if (v >= 1 && lastLanded >= 0 && now - lastLanded >= 800 && elapsed >= MIN_MS) { setPhase("leaving"); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("load", onLoad); lockScroll(false); };
  }, []);

  useEffect(() => {
    if (phase !== "leaving") return;
    lockScroll(false);
    document.documentElement.classList.add("intro-open");
    const el = cover.current, d = disc.current;
    if (!el || !d || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = window.setTimeout(() => { played = true; setPhase("gone"); }, 400);
      return () => clearTimeout(t);
    }
    const start = performance.now();
    const W = window.innerWidth, H = window.innerHeight;
    const discR = Math.min(W, H) * 0.2;
    const far = Math.hypot(W, H) / 2 + 4; // the hole's radius once it reaches every corner
    let raf = 0;
    const step = (now: number) => {
      const t = now - start;
      const k = inOut(span(t, EXIT.hole));
      const hole = k * far;
      // The disc swells first, then runs just ahead of the hole's edge and fades as it widens.
      const r = Math.max(outCubic(span(t, EXIT.disc)) * discR, hole + 28 * (1 - k));
      d.style.transform = `translate(-50%, -50%) scale(${r / 100})`;
      d.style.opacity = String(0.9 * (1 - k));
      el.style.setProperty("--hole", `${hole}px`);
      if (t >= EXIT.hole[1]) { played = true; setPhase("gone"); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  if (phase === "gone") return null;
  return (
    <div ref={cover} className={`intro${phase === "leaving" ? " leaving" : ""}`} role="status" aria-live="polite" aria-label={phase === "leaving" ? "Loaded" : "Loading Cairn"}>
      <span ref={disc} className="intro-disc" aria-hidden />
      <p className="intro-word" aria-hidden>
        {LETTERS.map((l, i) => <span key={i} className={`intro-letter${shown > i + 0.999 || (i === 0 && shown >= 1) ? " on" : ""}`}>{l}</span>)}
      </p>
    </div>
  );
}
