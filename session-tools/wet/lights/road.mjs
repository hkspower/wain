import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import * as M from "./model.mjs";
const LAMP_COLUMNS = { spacing: 42, lat: 8.6 };
import { Track } from "/home/user/wain/src/game/track.ts";
import { LOW_BEAM, cookieValue, lampTargetY } from "/home/user/wain/src/game/lowbeam.ts";
const { V } = M;
export const track = new Track();
const L3 = (v) => [v.x, v.y, v.z];
const E0 = M.irradiance(); // mean radiance over the up hemisphere of the bake
// colours, linear
const hexLin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const nl = (c) => { const y = M.luma(c); return c.map((v) => y + (v - y) * 0.5); };
export function rig(hour) {
  const az = ((hour - 6) / 24) * Math.PI * 2, alt = Math.sin(az), t = Math.tan(26 * Math.PI / 180);
  const key = V.norm([Math.cos(az), t, Math.sin(az) * (alt >= 0 ? 1 : -1)]);
  const mp = [Math.cos(az) * 520, 520 * t, Math.sin(az) * 520 * (alt >= 0 ? 1 : -1)];
  const fill = V.norm([-mp[0] * 0.62, Math.min(mp[1] * 0.9, Math.max(120, mp[1] * 0.42)), -mp[2] * 0.62]);
  return { key, keyC: V.mul(nl([0.75, 0.82, 1]), 1.15), fill, fillC: V.mul(nl([0.43, 0.5615, 0.7]), 1.15 * 0.3), hemi: V.mul(nl([0.195, 0.22, 0.27]), 0.55) };
}
// asphalt: map value v ~ 34 + 30h + 74*stone; mean h ~ .5 -> ~50/255
const ALB = [50, 51, 52].map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4);
export function shade({ P, cam, n = [0, 1, 0], wet, hour, carS, carLat, headK = 1, rmap = 0.92, envI = 1, lampPos, rough }) {
  const Vv = V.norm(V.sub(cam, P)), nv = Math.max(1e-3, V.dot(n, Vv));
  const r = Math.min(1, Math.max(0.0525, rough ?? rmap * (1 - 0.65 * wet))), R = rig(hour), out = {};
  const add = (k, c) => { out[k] = V.add(out[k] ?? [0, 0, 0], c); };
  const direct = (k, Ld, col, spec = true, diff = true) => {
    const g = M.ggx(Ld, Vv, n, r); if (g.nl <= 0) return;
    if (spec) add(k + ".spec", V.mul(col, g.f * g.nl)); if (diff) add(k + ".diff", col.map((c, i) => (c * g.nl * ALB[i]) / Math.PI));
  };
  // IBL
  const refl = V.sub(V.mul(n, 2 * V.dot(n, Vv)), Vv), k4 = r ** 4, Rm = V.norm(refl.map((v, i) => v + (n[i] - v) * k4));
  const pf = M.prefilter(Rm, r, globalThis.PFN ?? 512), S = M.iblSpec(r, nv);
  add("ibl.dome", V.mul(pf.dome, S.ss * envI)); add("ibl.lampballs", V.mul(pf.lamps, S.ss * envI)); add("ibl.diffuse", E0.map((e, i) => e * envI * (S.ms + ALB[i] * (1 - S.ss - S.ms))));
  add("hemi", R.hemi.map((c, i) => (c * ALB[i]) / Math.PI));
  direct("moon", R.key, R.keyC); direct("fill", R.fill, R.fillC);
  // the four nearest columns' spots (290 cd, decay 2, 40 m window), and every painted pool / streak
  const Lc = track.length, sp = LAMP_COLUMNS.spacing, cnt = Math.floor(Lc / sp), p = new THREE.Vector3(), q = new THREE.Vector3(), tan = new THREE.Vector3();
  const lampC = hexLin(0xe8f0ff), i0 = Math.round(track.wrap(carS) / sp), carP = L3(track.pose(carS, carLat, p, q));
  const cols = []; for (let j = -4; j <= 6; j++) { const i = ((i0 + j) % cnt + cnt) % cnt, s = i * sp, sg = i % 2 === 0 ? 1 : -1; const lens = L3(track.pose(s, sg * (LAMP_COLUMNS.lat - 2.8), p, q)); lens[1] = 11.98; const pool = L3(track.pose(s, sg * 4.6, p, q)); pool[1] = 0; track.tangentAt(s, tan); cols.push({ lens, pool, tan: L3(tan), s, sg }); }
  cols.sort((a, b) => Math.hypot(a.lens[0] - carP[0], a.lens[2] - carP[2]) - Math.hypot(b.lens[0] - carP[0], b.lens[2] - carP[2]));
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  cols.forEach((c, i) => {
    if (i < 4) {
      const d = Math.hypot(c.lens[0] - carP[0], c.lens[2] - carP[2]), f = 1 - ss(38, 52, d);
      const v = V.sub(c.lens, P), D = V.len(v), Ld = V.mul(v, 1 / D), ax = V.norm(V.sub(c.pool, c.lens)), ca = -V.dot(Ld, ax);
      const cone = ss(Math.cos(1.13), Math.cos(1.13 * 0.5), ca), I = 290 * f * cone * Math.pow(D, -2) * Math.max(0, 1 - (D / 40) ** 4) ** 2;
      if (I > 0) direct("streetspots", Ld, V.mul(lampC, I));
    }
    // painted pool: 17 m disc, 1.55 along, 0.85 across, additive, 0.42 opacity (not a function of wetness)
    const dv = V.sub(P, c.pool), al = V.dot(dv, c.tan) / 1.55, cr = (dv[0] * -c.tan[2] + dv[2] * c.tan[0]) / 0.85, rr = Math.hypot(al, cr) / 17 * 64;
    if (rr < 64) { const st = [[4, .74], [4 + 60 * .34, .4], [4 + 60 * .62, .15], [64, 0]]; let a = .74; for (let k = 1; k < 4; k++) if (rr > st[k - 1][0]) a = st[k - 1][1] + (st[k][1] - st[k - 1][1]) * Math.min(1, (rr - st[k - 1][0]) / (st[k][0] - st[k - 1][0])); add("pools", V.mul(hexLin(0xdce6fa), a * 0.42)); }
    // streak: 1.4 x 12 m at lat 5.8, centred 5 m back, 0.42
    const sl = V.sub(P, c.lens), a2 = V.dot(sl, c.tan) + 5, c2 = Math.abs(sl[0] * -c.tan[2] + sl[2] * c.tan[0]);
    if (Math.abs(a2) < 6 && c2 < 0.7) { const u = (6 - a2) / 12, a = u < .35 ? .8 + (.32 - .8) * u / .35 : .32 * (1 - (u - .35) / .65); add("streaks", V.mul(hexLin(0xd4e0f8), a * 0.42 * (1 - c2 / 0.7))); }
  });
  // headlamps: 1500 cd each, cookie, decay 1.4, 95 m window, halogen colour
  const Tn = new THREE.Vector3(); track.tangentAt(carS, Tn); const fw = L3(Tn), side = [-fw[2], 0, fw[0]];
  const hc = hexLin(0xfff2cc);
  for (const x of [-0.7, 0.7]) {
    const lp = V.add(V.add(carP, V.mul(fw, lampPos?.z ?? 2.2)), V.mul(side, x)); lp[1] = lampPos?.y ?? 0.6;
    const v = V.sub(P, lp), z = V.dot(v, fw), xx = V.dot(v, side), y = v[1]; if (z <= 0.3) continue;
    const yaw = Math.atan(xx / z) * 180 / Math.PI, pitch = (Math.atan(y / z) + Math.atan(LOW_BEAM.aimDrop)) * 180 / Math.PI; // + = driver's right
    const ck = cookieValue("halogen", "low", yaw, pitch), D = V.len(v), I = 1500 * headK * ck * Math.pow(Math.max(D, 0.01), -1.4) * Math.max(0, 1 - (D / 95) ** 4) ** 2;
    if (I <= 0) continue; const Ld = V.mul(v, -1 / D), col = V.mul(hc, I); direct("headlamps", Ld, col);
    const obs = Math.max(0, V.dot(Vv, Ld)), nlg = Math.max(0, V.dot(n, Ld)); add("headlamps.retro", col.map((c, i) => 6 * obs ** 120 * nlg * c * ALB[i] / Math.PI));
  }
  return out;
}
export const total = (o) => Object.values(o).reduce((a, b) => V.add(a, b), [0, 0, 0]);
