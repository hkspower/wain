// The whole game in node, with nothing drawn.
//
// Driving is arithmetic: the car, the road, the traffic and the tyres need
// no picture. The engine builds its scene on a WebGL context, so this hands
// it one that accepts everything and does nothing, and a page that is not
// there. What comes back is the real engine (src/game/engine.ts), stepped by
// hand, thousands of frames a second.
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import "./dom-stub.mjs";

// engine.ts imports types as if they were values, which node's own type
// stripping leaves in; the compiler knows better.
register("./ts-loader.mjs", import.meta.url);

const noop = () => {};
const names = new Map();
const glName = (k) => { if (!names.has(k)) names.set(k, 0x9000 + names.size); return names.get(k); };
const gl = new Proxy({}, {
  get(_t, k) {
    if (typeof k !== "string") return undefined;
    if (k === "canvas") return canvas;
    if (/^[A-Z0-9_]+$/.test(k)) return glName(k);
    if (k === "getContextAttributes") return () => ({ alpha: false, antialias: true });
    if (k === "getExtension") return () => null;
    if (k === "getSupportedExtensions") return () => [];
    if (k === "isContextLost") return () => false;
    if (k === "getShaderPrecisionFormat") return () => ({ precision: 23, rangeMin: 127, rangeMax: 127 });
    if (k === "getParameter") return (p) => {
      if (p === glName("VERSION")) return "WebGL 2.0 (none)";
      if (p === glName("SHADING_LANGUAGE_VERSION")) return "WebGL GLSL ES 3.00";
      if (p === glName("SCISSOR_BOX") || p === glName("VIEWPORT")) return new Int32Array([0, 0, 1280, 720]);
      if (p === glName("ALIASED_POINT_SIZE_RANGE")) return new Float32Array([1, 1024]);
      return 4096;
    };
    if (k === "getProgramParameter" || k === "getShaderParameter") return (_p, what) => (what === glName("ACTIVE_UNIFORMS") || what === glName("ACTIVE_ATTRIBUTES") ? 0 : true);
    if (k === "getProgramInfoLog" || k === "getShaderInfoLog" || k === "getShaderSource") return () => "";
    if (k === "checkFramebufferStatus") return () => glName("FRAMEBUFFER_COMPLETE");
    if (/^create/.test(k)) return () => ({});
    if (k === "getUniformLocation") return () => ({});
    if (k === "getAttribLocation") return () => 0;
    if (k === "getError") return () => 0;
    return noop;
  },
});
const canvas = {
  width: 1280, height: 720, clientWidth: 1280, clientHeight: 720, style: {},
  getContext: (kind) => (kind === "webgl2" || kind === "webgl" ? gl : null),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  addEventListener: noop, removeEventListener: noop, setAttribute: noop,
  requestPointerLock: noop,
};
const store = new Map();
globalThis.window = globalThis;
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k), clear: () => store.clear(),
};
for (const k of ["addEventListener", "removeEventListener", "dispatchEvent"]) globalThis[k] ??= noop;
globalThis.devicePixelRatio ??= 1; globalThis.innerWidth ??= 1280; globalThis.innerHeight ??= 720;
globalThis.matchMedia ??= () => ({ matches: false, addEventListener: noop, removeEventListener: noop });
globalThis.requestAnimationFrame ??= () => 0; globalThis.cancelAnimationFrame ??= noop;
globalThis.screen ??= { width: 1280, height: 720 };
globalThis.location ??= { href: "http://localhost/", search: "", origin: "http://localhost", pathname: "/" };
globalThis.Path2D ??= class { constructor() { return new Proxy(this, { get: () => noop }); } };
globalThis.ProgressEvent ??= class extends Event { constructor(type, init) { super(type); Object.assign(this, init); } };
globalThis.Image ??= class { set src(_v) {} addEventListener() {} removeEventListener() {} };
// A car's model comes off the disk; everything else is not there.
process.env.NEXT_PUBLIC_ASSET_BASE = "http://assets.test";
globalThis.fetch = async (req) => {
  const url = String(typeof req === "string" ? req : req.url);
  const path = url.startsWith("http://assets.test/models/whole-") && "public" + new URL(url).pathname;
  return path && existsSync(path) ? new Response(readFileSync(path)) : new Response(null, { status: 404 });
};

/** Build the engine. `garage` is the save it starts from. */
export async function buildEngine(garage) {
  if (garage) store.set("gulf-road-nights-garage", JSON.stringify(garage));
  store.set("gulf-road-nights-onboarded", "2");
  const { GameEngine } = await import("../../src/game/engine.ts");
  const events = new Proxy({}, { get: () => noop });
  const e = new GameEngine(canvas, events);
  if (e.composer) e.composer.render = noop;
  for (let i = 0; i < 400 && !e.carBody.userData.wholeCarVerdict && e.tune.whole; i++) await new Promise((r) => setTimeout(r, 25));
  return e;
}
