"use client";
// One requestAnimationFrame loop for the landing page. Lenis advances first, then each
// scroll-driven section reads its own progress and writes styles straight to its elements.
import Lenis from "lenis";

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Where v sits between a and b, clamped to 0–1. */
export const range = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
export const smoothstep = (t: number) => t * t * (3 - 2 * t);
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

type Sub = (time: number) => void;
const subscribers = new Set<Sub>();
let lenis: Lenis | null = null;

/** 0 when the section's top meets the viewport top, 1 when its pinned child is about to unpin. */
export function pinProgress(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight;
  return { p: clamp(-rect.top / Math.max(1, rect.height - vh)), rect, vh };
}

/** Start once. Returns a stop function. Reduced motion keeps native scrolling. */
export function startScroll() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) lenis = new Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 0.9 });
  if (document.documentElement.classList.contains("scroll-locked")) lenis?.stop();
  let raf = 0;
  const loop = (time: number) => {
    lenis?.raf(time);
    subscribers.forEach((fn) => fn(time));
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    lenis?.destroy();
    lenis = null;
  };
}

/** Hold the page still (the intro screen is up) or let it scroll again. */
export function lockScroll(on: boolean) {
  document.documentElement.classList.toggle("scroll-locked", on);
  if (on) { lenis?.stop(); window.scrollTo(0, 0); } else lenis?.start();
}

export function onFrame(fn: Sub) {
  subscribers.add(fn);
  return () => { subscribers.delete(fn); };
}

/** Run render(p) for one pinned section, only while it's on screen and only when progress moved. */
export function drive(section: HTMLElement, render: (p: number) => void) {
  let last = -1;
  return onFrame(() => {
    const { p, rect, vh } = pinProgress(section);
    if (rect.bottom < 0 || rect.top > vh) return;
    if (Math.abs(p - last) < 0.00005) return;
    last = p;
    render(p);
  });
}

/** In-page links glide through Lenis instead of jumping. */
export function scrollToTarget(selector: string) {
  const target = document.querySelector<HTMLElement>(selector);
  if (!target) return;
  if (lenis) lenis.scrollTo(target, { duration: 1.6 });
  else target.scrollIntoView();
}

/** Watches [data-reveal] inside root; the first time each is seen it gets .is-in. */
export function watchReveals(root: HTMLElement) {
  if (!("IntersectionObserver" in window)) {
    root.querySelectorAll("[data-reveal]").forEach((el) => el.classList.add("is-in"));
    return () => {};
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("is-in");
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -10% 0px" },
  );
  const watch = () => root.querySelectorAll("[data-reveal]:not(.is-in)").forEach((el) => io.observe(el));
  watch();
  const mo = new MutationObserver(watch);
  mo.observe(root, { childList: true, subtree: true });
  // Never leave a blank page if something stalls.
  const fallback = window.setTimeout(() => root.querySelectorAll("[data-reveal]").forEach((el) => el.classList.add("is-in")), 4000);
  return () => { mo.disconnect(); io.disconnect(); clearTimeout(fallback); };
}

/** A single line that runs edge to edge: measured at a probe size, scaled to its container. */
export function fitText(el: HTMLElement) {
  const parent = el.parentElement!;
  const PROBE = 100;
  const fit = () => {
    el.style.fontSize = `${PROBE}px`;
    const cs = getComputedStyle(parent);
    const available = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const natural = el.offsetWidth;
    if (natural > 0) el.style.fontSize = `${(PROBE * available) / natural}px`;
  };
  fit();
  void document.fonts?.ready.then(fit);
  const ro = new ResizeObserver(fit);
  ro.observe(parent);
  return () => ro.disconnect();
}
