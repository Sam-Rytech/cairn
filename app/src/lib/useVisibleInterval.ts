"use client";
import { useEffect } from "react";

/**
 * Runs fn now and every `ms` while the tab is visible. A hidden tab stops polling (no RPC calls
 * for a page nobody is looking at) and refreshes the moment it's shown again.
 */
export function useVisibleInterval(fn: () => void, ms: number) {
  useEffect(() => {
    fn();
    let id = 0;
    const start = () => { window.clearInterval(id); id = window.setInterval(fn, ms); };
    const onVis = () => { if (document.hidden) window.clearInterval(id); else { fn(); start(); } };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [fn, ms]);
}
