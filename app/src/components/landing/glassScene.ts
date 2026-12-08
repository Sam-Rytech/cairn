"use client";
// The landing hero's WebGL scene: a headline drawn into a 2D canvas, a rotatable glass cuboid
// that refracts it with six-band chromatic dispersion, and a dither layer that turns the whole
// picture into dots and bursts them outward as the visitor scrolls past.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { startModelLoad, type ModelJob } from "./modelLoad";

const FOV = 30;
const CAM_Z = 10;
export const GROUND = "#10175f";      // indigo-900: the page's one dark, shared with the chart panel and footer
const HANDOFF = "#f4f7ff";            // the crash section's ground (indigo-50)

const glassVert = /* glsl */ `
varying vec3 vNormal;
varying vec3 vEye;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vec4 mvPos = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPos;
  vNormal = normalize(normalMatrix * normal);
  vEye = normalize(mvPos.xyz);
}`;

const glassFrag = /* glsl */ `
uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform float uIorR, uIorY, uIorG, uIorC, uIorB, uIorP;
uniform float uRefractPower, uChromatic, uSaturation, uShininess, uDiffuseness, uFresnelPower, uBackside;
uniform vec3 uLight;
varying vec3 vNormal;
varying vec3 vEye;

vec3 sat(vec3 rgb, float adj) {
  vec3 W = vec3(0.2125, 0.7154, 0.0721);
  vec3 i = vec3(dot(rgb, W));
  return mix(i, rgb, adj);
}
float spec(vec3 light, float shininess, float diffuseness, vec3 n, vec3 eye) {
  vec3 lightVector = normalize(-light);
  vec3 halfVector = normalize(-eye + lightVector);
  float NdotL = dot(n, lightVector);
  float NdotH = dot(n, halfVector);
  float kDiffuse = max(0.0, NdotL);
  float kSpecular = pow(max(NdotH, 0.0), shininess);
  return kSpecular + kDiffuse * diffuseness;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec3 n = normalize(vNormal);
  if (uBackside > 0.5) n = -n;
  vec3 eye = normalize(vEye);
  vec3 color = vec3(0.0);
  const int LOOP = 16;
  for (int i = 0; i < LOOP; i++) {
    float slide = float(i) / float(LOOP) * 0.045;
    vec3 rR = refract(eye, n, 1.0 / uIorR);
    vec3 rY = refract(eye, n, 1.0 / uIorY);
    vec3 rG = refract(eye, n, 1.0 / uIorG);
    vec3 rC = refract(eye, n, 1.0 / uIorC);
    vec3 rB = refract(eye, n, 1.0 / uIorB);
    vec3 rP = refract(eye, n, 1.0 / uIorP);
    vec3 tR = texture2D(uTexture, uv + rR.xy * (uRefractPower + slide * 1.0) * uChromatic).rgb;
    vec3 tY = texture2D(uTexture, uv + rY.xy * (uRefractPower + slide * 1.0) * uChromatic).rgb;
    vec3 tG = texture2D(uTexture, uv + rG.xy * (uRefractPower + slide * 2.0) * uChromatic).rgb;
    vec3 tC = texture2D(uTexture, uv + rC.xy * (uRefractPower + slide * 2.5) * uChromatic).rgb;
    vec3 tB = texture2D(uTexture, uv + rB.xy * (uRefractPower + slide * 3.0) * uChromatic).rgb;
    vec3 tP = texture2D(uTexture, uv + rP.xy * (uRefractPower + slide * 1.0) * uChromatic).rgb;
    float r = tR.x * 0.5;
    float y = (tY.x * 2.0 + tY.y * 2.0 - tY.z) / 6.0;
    float g = tG.y * 0.5;
    float c = (tC.y * 2.0 + tC.z * 2.0 - tC.x) / 6.0;
    float b = tB.z * 0.5;
    float p = (tP.z * 2.0 + tP.x * 2.0 - tP.y) / 6.0;
    float R = r + (2.0 * p + 2.0 * y - c) / 3.0;
    float G = g + (2.0 * y + 2.0 * c - p) / 3.0;
    float B = b + (2.0 * c + 2.0 * p - y) / 3.0;
    color += vec3(R, G, B);
  }
  color /= float(LOOP);
  color = sat(color, uSaturation);
  float s = spec(uLight, uShininess, uDiffuseness, n, eye)
          + 0.6 * spec(vec3(1.0, 1.0, -1.0), uShininess * 0.6, uDiffuseness * 0.5, n, eye);
  color += s * (uBackside > 0.5 ? 0.35 : 1.0);
  float f = pow(1.0 + dot(eye, n), uFresnelPower);
  color = mix(color, vec3(1.0), f * (uBackside > 0.5 ? 0.25 : 0.55));
  color += vec3(0.004, 0.005, 0.007);
  gl_FragColor = vec4(color, 1.0);
#include <colorspace_fragment>
}`;

const quadVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const quadFrag = /* glsl */ `
uniform sampler2D uTex;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uTex, vUv);
  gl_FragColor.a = uOpacity;
#include <colorspace_fragment>
}`;

// One point per dither cell. Ordered (Bayer 4×4) threshold against the scene's brightness;
// on the burst each dot flies outward from the cube's centre, grows a little and fades.
const dotVert = /* glsl */ `
uniform sampler2D uScene;
uniform float uBurst;
uniform float uAppear;
uniform vec2 uCenter;
uniform float uAspect;
uniform float uSize;
attribute vec2 aGrid;
attribute float aRand;
attribute float aBayer;
varying float vAlpha;
varying float vRand;
void main() {
  vec3 c = texture2D(uScene, aGrid).rgb;
  float lum = pow(clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 0.55);
  // The ink ground stays empty: only the headline and the glass become dots.
  float on = step(0.1 + aBayer * 0.85, lum);
  vec2 d = (aGrid - uCenter) * vec2(uAspect, 1.0);
  float len = length(d) + 1e-4;
  vec2 dir = d / len;
  float ang = (aRand - 0.5) * 0.6;
  dir = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * dir;
  float b = uBurst;
  float travel = b * b * (0.6 + 3.4 * aRand) * (0.3 + len);
  vec2 off = dir * travel;
  off.x /= uAspect;
  vec2 p = aGrid * 2.0 - 1.0 + off * 2.0;
  vAlpha = on * uAppear * (1.0 - smoothstep(0.3, 1.0, b * (0.7 + 0.6 * aRand)));
  vRand = aRand;
  gl_Position = vAlpha < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(p, 0.0, 1.0);
  gl_PointSize = uSize * (1.0 + b * 1.4 * aRand);
}`;
const dotFrag = /* glsl */ `
varying float vAlpha;
varying float vRand;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  if (dot(q, q) > 0.25) discard;
  vec3 col = mix(vec3(0.93, 0.95, 1.0), vec3(0.65, 0.73, 1.0), step(0.72, vRand));
  gl_FragColor = vec4(col, vAlpha);
}`;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export type SceneState = { appear: number; burst: number; handoff: number };
export type GlassScene = {
  layout: () => void;
  frame: (dt: number, state: SceneState) => void;
  spin: (dir: 1 | -1) => void;
  center: () => { x: number; y: number };
  ready: Promise<void>;
  warm: () => boolean;
  destroy: () => void;
};

export function createGlassScene(canvas: HTMLCanvasElement, opts: { lines: string[]; fontFamily: string; fontWeight: number; reducedMotion: boolean; onModel: () => void; onProgress?: (f: number) => void; model?: ModelJob }): GlassScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 1.5, alpha: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Reading shader logs forces each compile to finish on the spot; the shaders are fixed, so skip it.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  // Clear colours are written to the screen as-is, so lerp and store them as sRGB values.
  const srgb = (hex: string) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b].map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); };
  const ground = srgb(GROUND), handoff = srgb(HANDOFF);
  const clear = new THREE.Color();
  const setClear = (t: number) => {
    clear.setRGB(...(ground.map((g, i) => g + (handoff[i]! - g) * t) as [number, number, number]), THREE.LinearSRGBColorSpace);
    renderer.setClearColor(clear, 1);
  };

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_Z);
  camera.lookAt(0, 0, 0);

  // Headline canvas → texture on a fullscreen quad.
  const text = document.createElement("canvas");
  const ctx = text.getContext("2d")!;
  const textTex = new THREE.CanvasTexture(text);
  textTex.colorSpace = THREE.SRGBColorSpace;
  textTex.minFilter = THREE.LinearFilter;
  textTex.magFilter = THREE.LinearFilter;
  textTex.generateMipmaps = false;
  const quad = (tex: THREE.Texture) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uOpacity: { value: 1 } }, vertexShader: quadVert, fragmentShader: quadFrag,
      depthTest: false, depthWrite: false, transparent: true,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    mesh.frustumCulled = false;
    return mesh;
  };
  const bgScene = new THREE.Scene();
  bgScene.add(quad(textTex));

  // Glass.
  const uniforms = (front: boolean) => ({
    uTexture: { value: null as THREE.Texture | null }, uResolution: { value: new THREE.Vector2(1, 1) },
    uIorR: { value: 1.15 }, uIorY: { value: 1.16 }, uIorG: { value: 1.18 }, uIorC: { value: 1.22 }, uIorB: { value: 1.22 }, uIorP: { value: 1.22 },
    uRefractPower: { value: front ? 0.3 : 0.22 }, uChromatic: { value: 0.5 }, uSaturation: { value: 1.08 },
    uShininess: { value: 90 }, uDiffuseness: { value: 0.02 }, uFresnelPower: { value: 5.0 }, uLight: { value: new THREE.Vector3(-1, 1, 1) },
    uBackside: { value: front ? 0 : 1 },
  });
  const frontMat = new THREE.ShaderMaterial({ uniforms: uniforms(true), vertexShader: glassVert, fragmentShader: glassFrag, side: THREE.FrontSide });
  const backMat = new THREE.ShaderMaterial({ uniforms: uniforms(false), vertexShader: glassVert, fragmentShader: glassFrag, side: THREE.BackSide });
  const scene = new THREE.Scene();
  const pivot = new THREE.Group();
  const spinner = new THREE.Group();
  spinner.rotation.set(-0.42, 0.62, 0.18);
  pivot.add(spinner);
  scene.add(pivot);
  const cube = new THREE.Mesh(new THREE.BufferGeometry(), frontMat);
  spinner.add(cube);

  const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const rtBack = rt(), rtFront = rt(), rtScene = rt();
  backMat.uniforms.uTexture.value = rtBack.texture;
  frontMat.uniforms.uTexture.value = rtFront.texture;

  // Dither layer.
  const sceneQuad = quad(rtScene.texture);
  const crispScene = new THREE.Scene();
  crispScene.add(sceneQuad);
  const dotMat = new THREE.ShaderMaterial({
    uniforms: { uScene: { value: rtScene.texture }, uBurst: { value: 0 }, uAppear: { value: 0 }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, uSize: { value: 4 } },
    vertexShader: dotVert, fragmentShader: dotFrag, transparent: true, depthTest: false, depthWrite: false,
  });
  const dots = new THREE.Points(new THREE.BufferGeometry(), dotMat);
  dots.frustumCulled = false;
  const dotScene = new THREE.Scene();
  dotScene.add(dots);

  let W = 1, H = 1, dpr = 1, mobile = false, sx = 0.5, sy = 0.5;
  let fontsReady = false;
  // The back pass only sees the headline, which changes on resize or font load, not every frame.
  let bgDirty = true;

  const drawHeadline = () => {
    text.width = Math.round(W * dpr);
    text.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, 0, W, H);
    let fs = Math.min(H * (mobile ? 0.16 : 0.19), W * (mobile ? 0.21 : 0.118));
    const font = (s: number) => `${opts.fontWeight} ${s}px ${opts.fontFamily}`;
    ctx.font = font(fs);
    const widest = Math.max(...opts.lines.map((l) => ctx.measureText(l).width));
    const pad = Math.min(120, Math.max(20, W * 0.0695)); // same as the CSS --pad-x
    const maxW = mobile ? W - pad * 2 : W * 0.5;
    if (widest > maxW) { fs *= maxW / widest; ctx.font = font(fs); }
    ctx.fillStyle = "#e9e9e9";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    // Headline on the left; the cube sits to its right and overlaps its tail, so the glass has words to bend.
    const cx = pad - fs * 0.04, cy = H * (mobile ? 0.31 : 0.43);
    const gap = fs * 1.07, cap = fs * 0.7;
    opts.lines.forEach((l, i) => ctx.fillText(l, cx, cy + cap / 2 + (i - (opts.lines.length - 1) / 2) * gap));
    textTex.needsUpdate = true;
    bgDirty = true;
  };

  const buildDots = () => {
    const cell = mobile ? 4 : 5;
    const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
    const n = cols * rows;
    const grid = new Float32Array(n * 2), rand = new Float32Array(n), bayer = new Float32Array(n), pos = new Float32Array(n * 3);
    let k = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++, k++) {
      grid[k * 2] = (i + 0.5) / cols;
      grid[k * 2 + 1] = 1 - (j + 0.5) / rows;
      rand[k] = Math.random();
      bayer[k] = (BAYER[(j % 4) * 4 + (i % 4)]! + 0.5) / 16;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aGrid", new THREE.BufferAttribute(grid, 2));
    g.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
    g.setAttribute("aBayer", new THREE.BufferAttribute(bayer, 1));
    dots.geometry.dispose();
    dots.geometry = g;
    dotMat.uniforms.uSize.value = cell * dpr * 0.82;
  };

  const layout = () => {
    W = Math.max(1, canvas.clientWidth);
    H = Math.max(1, canvas.clientHeight);
    // Four passes run every frame; past 1.5x the extra pixels cost far more than they show.
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    mobile = W < 768 || W / H < 1;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    for (const t of [rtBack, rtFront, rtScene]) t.setSize(bw, bh);
    bgDirty = true;
    frontMat.uniforms.uResolution.value.set(bw, bh);
    backMat.uniforms.uResolution.value.set(bw, bh);
    if (fontsReady) drawHeadline();
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z;
    const visW = visH * camera.aspect;
    sx = mobile ? 0.62 : 0.62;
    sy = mobile ? 0.5 : 0.44;
    pivot.position.set((sx - 0.5) * visW, (0.5 - sy) * visH, 0);
    const px = Math.min(H * (mobile ? 0.3 : 0.48), W * (mobile ? 0.5 : 0.28));
    pivot.scale.setScalar((px / H) * visH);
    dotMat.uniforms.uAspect.value = W / H;
    dotMat.uniforms.uCenter.value.set(sx, 1 - sy);
    buildDots();
  };

  // Model: downloaded and handed to a worker (weld, merge, centre, scale to 1) so the page never
  // freezes while it's processed. The page starts both before three.js arrives (see modelLoad).
  // If the worker fails, the same steps run here on the bytes already downloaded.
  let disposed = false;
  const useGeometry = (g: THREE.BufferGeometry) => {
    if (disposed) return;
    cube.geometry.dispose();
    cube.geometry = g;
    bgDirty = true;
    opts.onModel();
  };
  const fallbackBox = () => useGeometry(new RoundedBoxGeometry(1, 1, 1, 8, 0.12));
  const parseOnMainThread = (buf: ArrayBuffer) => new GLTFLoader().parse(
    buf, "",
    (gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const parts: THREE.BufferGeometry[] = [];
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        let g = m.geometry.clone();
        for (const a of ["uv", "color", "tangent"]) g.deleteAttribute(a);
        g = mergeVertices(g, 1e-4);
        g.computeVertexNormals();
        g.applyMatrix4(m.matrixWorld);
        parts.push(g);
      });
      const g = parts.length ? mergeGeometries(parts) : null;
      if (!g) return fallbackBox();
      g.computeBoundingBox();
      const box = g.boundingBox!, c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const k = 1 / Math.max(size.x, size.y, size.z);
      g.translate(-c.x, -c.y, -c.z);
      g.scale(k, k, k);
      useGeometry(g);
    },
    fallbackBox,
  );
  const job = opts.model ?? startModelLoad();
  const stopProgress = job.onProgress((f) => opts.onProgress?.(f));
  let worker: Worker | null = job.worker;
  let bytes: ArrayBuffer | null = null;
  const workerFailed = () => {
    worker?.terminate(); worker = null;
    if (bytes) parseOnMainThread(bytes);
  };
  if (worker) {
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data as { kind: string; position?: Float32Array; normal?: Float32Array; index?: Uint32Array | Uint16Array | null };
      if (m.kind === "error") return workerFailed();
      worker?.terminate(); worker = null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(m.position!, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(m.normal!, 3));
      if (m.index) g.setIndex(new THREE.BufferAttribute(m.index, 1));
      useGeometry(g);
    };
    worker.onerror = workerFailed;
  }
  job.bytes.then((buf) => {
    if (disposed) return;
    bytes = buf;
    if (!worker) return parseOnMainThread(buf);
    const copy = buf.slice(0); // the original stays here for a main-thread fallback; the copy is transferred
    worker.postMessage(copy, [copy]);
  }, fallbackBox);

  // Rotation: drag, inertia, idle drift, arrow spins.
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  const q = new THREE.Quaternion();
  const rotate = (dx: number, dy: number) => {
    if (dx) spinner.quaternion.premultiply(q.setFromAxisAngle(Y, dx));
    if (dy) spinner.quaternion.premultiply(q.setFromAxisAngle(X, dy));
  };
  let dragging = false, lastX = 0, lastY = 0, lastT = 0;
  let vx = 0, vy = 0;
  let releasedAt = performance.now() - 600;
  let spinLeft = 0;
  const down = (e: PointerEvent) => {
    dragging = true; spinLeft = 0; vx = vy = 0;
    lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("dragging");
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = (e.clientX - lastX) * 0.008, dy = (e.clientY - lastY) * 0.008;
    rotate(dx, dy);
    const k = 16.67 / Math.max(1, now - lastT);
    vx = dx * k; vy = dy * k;
    lastX = e.clientX; lastY = e.clientY; lastT = now;
  };
  const up = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    releasedAt = performance.now();
    if (performance.now() - lastT > 80) vx = vy = 0;
    canvas.releasePointerCapture?.(e.pointerId);
    canvas.classList.remove("dragging");
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  const fontsP = Promise.race([
    Promise.all([document.fonts.load(`${opts.fontWeight} 100px ${opts.fontFamily}`), document.fonts.ready]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).then(() => { fontsReady = true; drawHeadline(); });
  const onFonts = () => { if (fontsReady) drawHeadline(); };
  document.fonts.addEventListener?.("loadingdone", onFonts);

  const render = (state: SceneState) => {
    renderer.autoClear = true;
    if (bgDirty) {
      renderer.setRenderTarget(rtBack);
      renderer.render(bgScene, camera);
      bgDirty = false;
    }
    renderer.setRenderTarget(rtFront);
    renderer.render(bgScene, camera);
    renderer.autoClear = false;
    cube.material = backMat;
    renderer.render(scene, camera);
    cube.material = frontMat;
    renderer.autoClear = true;

    if (state.appear <= 0.001) {
      setClear(0);
      renderer.setRenderTarget(null);
      renderer.render(bgScene, camera);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
      return;
    }
    // Dithered: draw the finished picture to a target, then as dots on the screen.
    renderer.setRenderTarget(rtScene);
    renderer.render(bgScene, camera);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.autoClear = true;

    setClear(state.handoff);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.autoClear = false;
    (sceneQuad.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 1 - state.appear;
    if (state.appear < 1) renderer.render(crispScene, camera);
    dotMat.uniforms.uAppear.value = state.appear * (1 - state.handoff);
    dotMat.uniforms.uBurst.value = state.burst;
    renderer.render(dotScene, camera);
    renderer.autoClear = true;
  };

  const frame = (dt: number, state: SceneState) => {
    const t = Math.min(dt, 0.05);
    const f = t * 60;
    if (!dragging) {
      if (spinLeft !== 0) {
        const step = spinLeft * Math.min(1, 0.09 * f);
        rotate(step, 0);
        spinLeft -= step;
        if (Math.abs(spinLeft) < 0.0005) spinLeft = 0;
      } else {
        rotate(vx * f, vy * f);
        const damp = Math.pow(0.94, f);
        vx *= damp; vy *= damp;
        if (!opts.reducedMotion) {
          const since = (performance.now() - releasedAt) / 1000 - 0.6;
          const blend = Math.min(1, Math.max(0, since));
          rotate(0.0035 * f * blend, 0.0012 * f * blend);
        }
      }
    }
    if (fontsReady) render(state);
  };

  return {
    layout,
    frame,
    spin: (dir) => { vx = vy = 0; spinLeft += dir * (Math.PI / 2); },
    center: () => ({ x: sx, y: sy }),
    ready: fontsP,
    // Draw one dithered frame and one plain frame now, so every shader is compiled while the intro
    // still covers the page, instead of freezing the first scroll.
    warm: () => {
      if (!fontsReady) return false;
      render({ appear: 0.5, burst: 0.2, handoff: 0.5 });
      render({ appear: 0, burst: 0, handoff: 0 });
      return true;
    },
    destroy: () => {
      disposed = true;
      stopProgress();
      worker?.terminate();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      document.fonts.removeEventListener?.("loadingdone", onFonts);
      for (const t of [rtBack, rtFront, rtScene]) t.dispose();
      cube.geometry.dispose(); dots.geometry.dispose();
      frontMat.dispose(); backMat.dispose(); dotMat.dispose(); textTex.dispose();
      renderer.dispose();
    },
  };
}
