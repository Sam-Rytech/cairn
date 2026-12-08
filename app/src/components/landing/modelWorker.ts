// Fetches and prepares the hero's glass model off the main thread: parse the GLB, weld each part's
// vertices for smooth normals, merge the parts, centre them and scale the largest side to 1.
// Posts progress as it downloads, then the finished arrays (transferred, not copied).
import type { BufferGeometry, Mesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

type Out =
  | { kind: "progress"; f: number }
  | { kind: "done"; position: Float32Array; normal: Float32Array; index: Uint32Array | Uint16Array | null }
  | { kind: "error"; message: string };
const post = (m: Out, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async (e: MessageEvent<string>) => {
  try {
    const res = await fetch(e.data);
    if (!res.ok || !res.body) throw new Error(`model ${res.status}`);
    const total = Number(res.headers.get("content-length")) || 0;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (total) post({ kind: "progress", f: got / total });
    }
    const buf = new Uint8Array(got);
    let at = 0;
    for (const c of chunks) { buf.set(c, at); at += c.length; }

    const gltf = await new GLTFLoader().parseAsync(buf.buffer, "");
    gltf.scene.updateMatrixWorld(true);
    const parts: BufferGeometry[] = [];
    gltf.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      let g = m.geometry.clone();
      for (const a of ["uv", "color", "tangent"]) g.deleteAttribute(a);
      g = mergeVertices(g, 1e-4);
      g.computeVertexNormals();
      g.applyMatrix4(m.matrixWorld);
      parts.push(g);
    });
    const g = parts.length ? mergeGeometries(parts) : null;
    if (!g) throw new Error("model has no meshes");
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const s = 1 / Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
    g.translate(-(box.min.x + box.max.x) / 2, -(box.min.y + box.max.y) / 2, -(box.min.z + box.max.z) / 2);
    g.scale(s, s, s);
    const position = g.getAttribute("position").array as Float32Array;
    const normal = g.getAttribute("normal").array as Float32Array;
    const index = (g.getIndex()?.array ?? null) as Uint32Array | Uint16Array | null;
    post({ kind: "done", position, normal, index }, [position.buffer, normal.buffer, ...(index ? [index.buffer] : [])]);
  } catch (err) {
    post({ kind: "error", message: String(err) });
  }
};
