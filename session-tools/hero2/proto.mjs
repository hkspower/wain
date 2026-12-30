import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { driftMarks } from "./drift.mjs";

const require = createRequire("/home/user/wain/");
const { chromium } = require("playwright");
const here = path.dirname(new URL(import.meta.url).pathname);
const mark = fs.readFileSync("/home/user/wain/public/images/brand/night-racers-mark.svg", "utf8");
const markUri = "data:image/svg+xml;base64," + Buffer.from(mark).toString("base64");

const LANE = 145;
const DISC = 386; // logo diameter
const HALO = 16;
const FAR = 2600;

const CAR = { wheelbase: 150, track: 92, ribs: [-5.2, 0, 5.2] };
const ALONG = driftMarks({ axis: "y", swing: 200, width: 230, length: 1300, slip: 0.6, samples: 26, ...CAR });
const ACROSS = driftMarks({ axis: "x", swing: 215, width: 330, length: 2200, slip: 0.6, samples: 30, ...CAR });

const marks = (m, fade, cls) => `
    <g class="${cls}" fill="none" stroke="url(#${fade})" stroke-linecap="round" stroke-linejoin="round">
      <path d="${m.front}" stroke-width="7" opacity=".3"/>
      <path d="${m.rear}" stroke-width="3.4"/>
    </g>`;

// a painted straight-ahead arrow, pointing up, with its tip at 0,0
const ARROW = "M0 0L24 60H7V132H-7V60H-24Z";

export function svg({ arrows = true, w = { edge: 8, centre: 4, dash: 6 } } = {}) {
  return `
<svg viewBox="-320 -347 640 694" preserveAspectRatio="xMidYMid meet" class="art" aria-hidden="true">
  <defs>
    <linearGradient id="fadeY" gradientUnits="userSpaceOnUse" x1="0" y1="580" x2="0" y2="-580">
      <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".2" stop-color="#000"/>
      <stop offset=".8" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="fadeX" gradientUnits="userSpaceOnUse" x1="-1040" y1="0" x2="1040" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".3" stop-color="#000"/>
      <stop offset=".7" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <g stroke="#000" fill="none" shape-rendering="crispEdges">
    <path d="M${-2 * LANE} ${-FAR}V${FAR}M${2 * LANE} ${-FAR}V${FAR}" stroke-width="${w.edge}"/>
    <path d="M-6 ${-FAR}V${FAR}M6 ${-FAR}V${FAR}" stroke-width="${w.centre}"/>
    <path d="M${-LANE} ${-FAR}V${FAR}M${LANE} ${-FAR}V${FAR}" stroke-width="${w.dash}" stroke-dasharray="64 56" stroke-dashoffset="${(FAR + 28) % 120}"/>
  </g>
  ${arrows ? `<path d="${ARROW}" transform="translate(${1.5 * LANE} 222)"/><path d="${ARROW}" transform="translate(${-1.5 * LANE} -222) rotate(180)"/>` : ""}
  ${marks(ALONG, "fadeY", "along")}
  ${marks(ACROSS, "fadeX", "across")}
  <circle r="${DISC / 2 + HALO}" fill="#fff"/>
  <image href="${markUri}" x="${-DISC / 2}" y="${-DISC / 2}" width="${DISC}" height="${DISC}"/>
</svg>`;
}

const page = (opts) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#0d0d0f}
.nav{height:64px;background:#131316}
.hero{position:relative;min-height:72svh;overflow:hidden;background:#fff}
.art{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
@media (orientation: portrait){.across{display:none}}
@media (orientation: landscape){.along{display:none}}
.next{height:400px}</style>
<div class="nav"></div><section class="hero">${svg(opts)}</section><div class="next"></div>`;

if (process.argv[2] === "shoot") {
  const variants = { arrows: { arrows: true }, plain: { arrows: false } };
  const browser = await chromium.launch();
  for (const [v, opts] of Object.entries(variants)) {
    fs.writeFileSync(path.join(here, `${v}.html`), page(opts));
    for (const [name, w, h, dpr] of [["phone", 390, 844, 2], ["desktop", 1280, 800, 1], ["wide", 1920, 1080, 1], ["tablet", 820, 1180, 1]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      const pg = await ctx.newPage();
      await pg.goto("file://" + path.join(here, `${v}.html`));
      await pg.screenshot({ path: path.join(here, `${v}-${name}.png`) });
      await ctx.close();
    }
  }
  await browser.close();
  console.log("shot", Object.keys(variants).join(" "), "front", ALONG.front.length, "rear", ALONG.rear.length, ACROSS.front.length, ACROSS.rear.length);
}
