import fs from "node:fs";
import { PAINTS } from "/home/user/wain/src/game/paints.ts";
const mods = fs.readFileSync("/home/user/wain/src/game/mods.ts", "utf8");
const names = new Map<string, string>();
for (const m of mods.matchAll(/\{ id: "(paint-[a-z0-9-]+)", cat: "paint", name: "((?:[^"\\]|\\.)*)"/g)) names.set(m[1], m[2]);
const cells = PAINTS.map((p) => {
  const hex = "#" + p.hex.toString(16).padStart(6, "0");
  const lum = (0.2126 * ((p.hex >> 16) & 255) + 0.7152 * ((p.hex >> 8) & 255) + 0.0722 * (p.hex & 255)) / 255;
  const ink = lum > 0.55 ? "#111" : "#fff";
  return `<div class="c" style="background:${hex};color:${ink}"><b>${names.get(p.id) ?? p.id}</b><span>${hex}</span></div>`;
});
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Paint sheet</title><style>
body{margin:0;background:#0a0a0c;font:14px system-ui,sans-serif}
h1{color:#fff;font-size:20px;margin:16px}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;padding:0 16px 16px}
.c{height:110px;border-radius:10px;padding:12px;display:flex;flex-direction:column;justify-content:flex-end;box-shadow:inset 0 0 0 1px #0003}
.c span{font-size:12px;opacity:.8}</style></head><body><h1>Night Racers paint sheet · ${PAINTS.length} colours</h1><div class="g">${cells.join("")}</div></body></html>`;
fs.writeFileSync(process.env.SHEET_OUT as string, html);
console.log("cells", cells.length);
