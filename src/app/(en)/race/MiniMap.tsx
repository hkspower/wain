"use client";

import type { RefObject } from "react";
import type { HudData } from "@/game/engine";
import type { RoadMap } from "@/game/roadmap";

/**
 * The corner map.
 *
 * It was the whole lap as an outline 116 px across with a dot on it, which
 * says where on the lap you are and nothing a driver can use: the next bend
 * was two pixels of it. This is a dial, the partner of the one on the other
 * side of the screen.
 *
 *   inside   the road round the car, turning with it, so what is at the top
 *            of the dial is what is at the top of the windscreen. The view
 *            opens as the speed rises: a bend is shown with the same warning
 *            in seconds at 60 as at 250.
 *   the rim  the whole lap, once round from the start line at the top, in the
 *            two roads' own colours, with you, the rival and the pumps on it.
 *
 * Holding it still shows the full map, and so does a tap.
 */

/** The two roads' colours, the pair RoadMapView uses. */
const LEG = ["#f59e0b", "#f5f5f5"];
const YOU = "#ffffff";
/** The rival's mark, unless the colour-safe setting asks for another. */
export const MINI_RIVAL = "#ff4d42";
const PUMP = "#2fe08f";

export function MiniMap({
  canvasRef,
  pumpRef,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  pumpRef: RefObject<HTMLSpanElement | null>;
}) {
  return (
    <>
      {/* Buffer outsized for its CSS box, so the HUD zoom can enlarge it without it going soft. */}
      <canvas ref={canvasRef} width={440} height={440} className="mini-map__dial" />
      <span className="mini-map__foot">
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M1.5 1h5v10h-5zM2.6 2.2h2.8v2.4H2.6zM7 4h1.6v4.6c0 1.2 2 1.2 2 0V4.4L9 2.8" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
        <span ref={pumpRef} />
      </span>
    </>
  );
}

/** Metres of road from the car to the rim of the dial, at a speed in km/h. */
const reach = (kmh: number): number => 190 + Math.min(260, Math.max(0, kmh)) * 1.5;

/** Where on the lap a point of the map is: the path sample nearest to it. */
function lapAt(map: RoadMap, x: number, y: number): number {
  let best = Infinity, at = 0;
  for (let i = 0; i < map.path.length; i++) {
    const q = map.path[i], d = (q.x - x) ** 2 + (q.y - y) ** 2;
    if (d < best) { best = d; at = map.pathS[i]; }
  }
  return at;
}

/** Draws one frame. `turn` keeps the drawn heading and view between frames, so neither jumps. */
export function drawMiniMap(
  canvas: HTMLCanvasElement,
  map: RoadMap,
  d: NonNullable<HudData["map"]>,
  kmh: number,
  rivalInk: string,
  turn: { a: number; r: number; ready: boolean }
): void {
  const g = canvas.getContext("2d");
  if (!g) return;
  const w = canvas.width, c = w / 2, R = w * 0.485, rim = w * 0.064, inner = R - rim * 1.5;
  const want = reach(kmh);
  if (!turn.ready) Object.assign(turn, { a: d.facing, r: want, ready: true });
  const off = Math.atan2(Math.sin(d.facing - turn.a), Math.cos(d.facing - turn.a));
  turn.a += off * 0.22;
  turn.r += (want - turn.r) * 0.05;
  // The car sits below the middle: more of the dial is road to come than road gone by.
  const cy = c + inner * 0.36;
  const k = (inner * 1.3) / (turn.r * map.unitsPerMetre);

  g.clearRect(0, 0, w, w);
  g.fillStyle = "rgba(8,11,17,0.86)";
  g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fill();

  // --- the road round the car ---
  g.save();
  g.beginPath(); g.arc(c, c, inner, 0, Math.PI * 2); g.clip();
  g.translate(c, cy);
  g.rotate(-turn.a - Math.PI / 2);
  g.scale(k, k);
  g.translate(-d.px, -d.py);
  g.lineJoin = "round"; g.lineCap = "round";
  const stroke = (from: number, to: number, width: number, style: string) => {
    g.beginPath();
    for (let i = from; i <= to && i < map.path.length; i++) {
      const q = map.path[i];
      if (i === from) g.moveTo(q.x, q.y); else g.lineTo(q.x, q.y);
    }
    // The samples stop one short of the start line; the lap does not.
    if (to >= map.path.length - 1) g.lineTo(map.path[0].x, map.path[0].y);
    g.lineWidth = width / k; g.strokeStyle = style; g.stroke();
  };
  // The sea, down the whole of the first road: it is on the driver's left there, past the beach,
  // and it is what tells the two roads of the lap apart before any colour does.
  {
    const leg = map.legs[0], shore = 75 * map.unitsPerMetre, deep = 1500 * map.unitsPerMetre;
    const edge = (i: number, by: number): [number, number] => {
      const a = map.path[Math.max(leg.from, i - 1)], b = map.path[Math.min(leg.to, i + 1)], q = map.path[i];
      const tx = b.x - a.x, ty = b.y - a.y, n = Math.hypot(tx, ty) || 1;
      return [q.x + (ty / n) * by, q.y - (tx / n) * by];
    };
    g.beginPath();
    for (let i = leg.from; i <= leg.to && i < map.path.length; i++) { const [x, y] = edge(i, shore); if (i === leg.from) g.moveTo(x, y); else g.lineTo(x, y); }
    for (let i = Math.min(leg.to, map.path.length - 1); i >= leg.from; i -= 6) g.lineTo(...edge(i, deep));
    g.closePath(); g.fillStyle = "rgba(24,92,140,0.55)"; g.fill();
    g.lineWidth = (w * 0.008) / k; g.strokeStyle = "rgba(120,205,255,0.5)"; g.stroke();
  }
  for (const leg of map.legs) stroke(leg.from, leg.to, w * 0.098, "rgba(0,0,0,0.75)");
  map.legs.forEach((leg, i) => stroke(leg.from, leg.to, w * 0.066, LEG[i % LEG.length]));
  for (const leg of map.legs) stroke(leg.from, leg.to, w * 0.044, "#2a303b");
  map.legs.forEach((leg, i) => { g.setLineDash([w * 0.03 / k, w * 0.03 / k]); stroke(leg.from, leg.to, w * 0.006, LEG[i % LEG.length]); g.setLineDash([]); });
  const dot = (x: number, y: number, r: number, fill: string) => {
    g.beginPath(); g.arc(x, y, (w * r) / k, 0, Math.PI * 2);
    g.fillStyle = fill; g.fill();
    g.lineWidth = (w * 0.012) / k; g.strokeStyle = "rgba(4,6,9,0.95)"; g.stroke();
  };
  for (const m of map.markers) if (m.kind === "station") dot(m.x, m.y, 0.03, PUMP);
  for (const o of d.others) dot(o.x, o.y, 0.026, "#8fd4ff");
  if (d.rx >= 0) dot(d.rx, d.ry, 0.036, rivalInk);
  g.restore();

  // --- the rim: the lap, once round ---
  const ang = (s: number) => (s / map.lapLength) * Math.PI * 2 - Math.PI / 2;
  const mid = R - rim * 0.62;
  const band = (a: number, b: number, width: number, style: string) => {
    g.beginPath(); g.arc(c, c, mid, a, b); g.lineWidth = width; g.strokeStyle = style; g.stroke();
  };
  g.lineCap = "butt";
  band(0, Math.PI * 2, rim, "rgba(4,6,10,0.95)");
  map.legs.forEach((leg, i) => {
    const a = ang(map.pathS[leg.from]), b = leg.to >= map.path.length - 1 ? Math.PI * 1.5 : ang(map.pathS[leg.to]);
    g.globalAlpha = 0.42; band(a, b, rim * 0.52, LEG[i % LEG.length]);
    // What has been driven of this lap is lit.
    const here = ang(d.s);
    if (here > a) { g.globalAlpha = 1; band(a, Math.min(b, here), rim * 0.52, LEG[i % LEG.length]); }
    g.globalAlpha = 1;
  });
  const onRim = (s: number, r: number, fill: string) => {
    const a = ang(s);
    g.beginPath(); g.arc(c + Math.cos(a) * mid, c + Math.sin(a) * mid, r, 0, Math.PI * 2);
    g.fillStyle = fill; g.fill(); g.lineWidth = w * 0.01; g.strokeStyle = "rgba(4,6,9,0.95)"; g.stroke();
  };
  for (const m of map.markers) if (m.kind === "station") onRim(m.s, rim * 0.4, PUMP);
  g.fillStyle = "#fff"; g.fillRect(c - w * 0.006, c - R, w * 0.012, rim * 1.25);
  if (d.rx >= 0) onRim(lapAt(map, d.rx, d.ry), rim * 0.56, rivalInk);
  onRim(d.s, rim * 0.62, YOU);

  // --- the car, last, over its own road ---
  g.save();
  g.translate(c, cy);
  g.rotate(off * 0.78);
  const r = w * 0.062;
  g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.72, r * 0.78); g.lineTo(0, r * 0.4); g.lineTo(-r * 0.72, r * 0.78); g.closePath();
  g.fillStyle = YOU; g.fill(); g.lineWidth = w * 0.014; g.strokeStyle = "rgba(4,6,9,0.95)"; g.lineJoin = "round"; g.stroke();
  g.restore();
}
