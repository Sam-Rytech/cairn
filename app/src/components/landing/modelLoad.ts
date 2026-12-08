"use client";
// Starts the hero model's download and its worker as early as possible, in parallel with three.js,
// so loading costs the slowest of the three rather than all of them in a row. No three.js here.

export const MODEL_URL = "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260929_212926_92423081-b0e4-4f5a-b650-14af6c05c058.glb";

export interface ModelJob {
  /** The GLB's bytes. Shared across mounts, so a return visit to the page doesn't download it again. */
  bytes: Promise<ArrayBuffer>;
  /** Download progress 0–1; called at once with the progress so far. Returns an unsubscribe. */
  onProgress: (cb: (f: number) => void) => () => void;
  /** Worker that welds and merges the model off the main thread, or null if workers are unavailable. */
  worker: Worker | null;
}

let shared: { bytes: Promise<ArrayBuffer>; subs: Set<(f: number) => void>; last: number } | null = null;

function download() {
  if (shared) return shared;
  const s = { bytes: null as unknown as Promise<ArrayBuffer>, subs: new Set<(f: number) => void>(), last: 0 };
  const tell = (f: number) => { s.last = f; s.subs.forEach((cb) => cb(f)); };
  // Same request as the <link rel="preload" as="fetch" crossorigin="anonymous"> in the page head,
  // so the browser hands over the response it has already started.
  s.bytes = fetch(MODEL_URL).then(async (res) => {
    if (!res.ok) throw new Error(`model ${res.status}`);
    const total = Number(res.headers.get("content-length")) || 0;
    if (!res.body || !total) { const b = await res.arrayBuffer(); tell(1); return b; }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      tell(Math.min(got / total, 1));
    }
    const out = new Uint8Array(got);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    tell(1);
    return out.buffer;
  });
  // A failed download may be retried on the next mount.
  s.bytes.catch(() => { if (shared === s) shared = null; });
  shared = s;
  return s;
}

export function startModelLoad(): ModelJob {
  const s = download();
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL("./modelWorker.ts", import.meta.url), { type: "module" });
  } catch {
    worker = null;
  }
  return {
    bytes: s.bytes,
    onProgress: (cb) => { s.subs.add(cb); cb(s.last); return () => { s.subs.delete(cb); }; },
    worker,
  };
}
