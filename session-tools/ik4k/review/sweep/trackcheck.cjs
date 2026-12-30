// Offline: transpile src/game/track.ts in memory and ask which way the road bends at the sweep.
const ts = require('/home/user/wain/node_modules/typescript');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const src = fs.readFileSync('/home/user/wain/src/game/track.ts', 'utf8');
const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
const m = new Module('/home/user/wain/src/game/track.js');
m.filename = '/home/user/wain/src/game/track.js';
m.paths = Module._nodeModulePaths('/home/user/wain/src/game');
m._compile(out, m.filename);
const T = m.exports;
console.log('exports:', Object.keys(T).join(', '));
const THREE = require('/home/user/wain/node_modules/three');
let track;
for (const k of Object.keys(T)) { if (/^(create|build|make).*Track/i.test(k) && typeof T[k] === 'function') { try { track = T[k](); console.log('built via', k); break; } catch (e) { console.log(k, 'threw', e.message); } } }
if (!track && T.Track) { try { track = new T.Track(); console.log('built via new Track()'); } catch (e) { console.log('new Track threw', e.message); } }
if (!track) process.exit(1);
const V = THREE.Vector3;
for (const s of [3040, 3060, 3089.5, 3100]) {
  const p = track.pointAt(s, new V()), t = track.tangentAt(s, new V()), side = track.sideAt(s, new V());
  const t2 = track.tangentAt(s + 8, new V());
  const crossY = t.z * t2.x - t.x * t2.z;
  const curv = -Math.asin(Math.max(-1, Math.min(1, crossY))) / 8;
  const p2 = track.pointAt(s + 30, new V());
  const dev = p2.clone().sub(p).sub(t.clone().multiplyScalar(30));
  // right-hand check of sideAt: (t x side).y should be -1 if side is to the right of t with y up (t x right = -up)
  const txs = new V().crossVectors(t, side);
  console.log(`s=${s} curvature=${curv.toFixed(5)} (v=33: latAccel ${(curv*33*33).toFixed(2)})  road 30 m ahead deviates ${dev.dot(side).toFixed(2)} m toward sideAt (+ = toward +lat)  (t x side).y=${txs.y.toFixed(2)}  halfWidth=${track.halfWidthAt ? track.halfWidthAt(s).toFixed(2) : '?'}`);
}
