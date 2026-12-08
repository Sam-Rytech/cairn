// Prepares the hero's glass model off the main thread (the page sends the downloaded bytes): parse
// the GLB, weld each part's vertices for smooth normals, merge the parts, centre them and scale the
// largest side to 1. Posts the finished arrays back (transferred, not copied).
import type { BufferGeometry, Mesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

type Out =
  | { kind: "done"; position: Float32Array; normal: Float32Array; index: Uint32Array | Uint16Array | null }
  | { kind: "error"; message: string };
const post = (m: Out, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async (e: MessageEvent<ArrayBuffer | string>) => {
  try {
    let data: ArrayBuffer;
    if (typeof e.data === "string") {
      const res = await fetch(e.data);
      if (!res.ok) throw new Error(`model ${res.status}`);
      data = await res.arrayBuffer();
    } else data = e.data;

    const gltf = await new GLTFLoader().parseAsync(data, "");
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
