// The page as claude.ai serves it (wrapped in its skeleton), over a small local server, with a stand-in for saving.
import { createRequire } from "node:module"; import http from "node:http"; import { readFileSync, existsSync } from "node:fs"; import path from "node:path";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core"); const root = process.argv[2], out = process.argv[3];
const type = { ".html": "text/html;charset=utf-8", ".svg": "image/svg+xml", ".webp": "image/webp", ".zip": "application/zip", ".json": "application/json" };
const wrap = (b) => `<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${b}</body></html>`;
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]), f = path.join(root, u === "/" ? "index.html" : u); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": type[path.extname(f)] || "application/octet-stream" }); const b = readFileSync(f); r.end(u === "/" ? wrap(b.toString()) : b); }).listen(0);
await new Promise((r) => srv.once("listening", r)); const url = `http://127.0.0.1:${srv.address().port}/`; const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
for (const [name, w, h] of [["phone", 390, 844], ["pane", 720, 900], ["desk", 1280, 860]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text())); p.on("response", (r) => r.status() >= 400 && errs.push(r.status() + " " + r.url().slice(-50)));
  await p.addInitScript(() => { window.saved = []; window.claude = { use: async (n) => n === "downloads" ? { save: async ({ filename, data }) => { window.saved.push([filename, data.size ?? data.length]); return { status: "saved" }; } } : null }; });
  await p.goto(url, { waitUntil: "load" }); await p.waitForTimeout(700); await p.screenshot({ path: `${out}-${name}-1.png` });
  const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, tiles: document.querySelectorAll("#sheets .t").length, mat: document.querySelectorAll("#mat .t").length }));
  await p.evaluate(() => document.querySelector("#your-car").scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: `${out}-${name}-2.png` });
  if (name !== "pane") {
    await p.selectOption("#pick", "anniversary-30"); await p.evaluate(() => document.querySelector("#sayings").scrollIntoView()); await p.waitForTimeout(900); await p.screenshot({ path: `${out}-${name}-3.png` });
    await p.fill("#find", "صقر"); o.found = await p.evaluate(() => [...document.querySelectorAll("#sheets .t span")].map((x) => x.textContent)); await p.fill("#find", ""); 
    await p.evaluate(() => document.querySelector('#sayings .t').click()); await p.waitForTimeout(700); await p.screenshot({ path: `${out}-${name}-4.png` });
    await p.click("#png"); await p.click("#svg"); await p.waitForTimeout(600); await p.click("#next"); await p.waitForTimeout(200); o.next = await p.textContent("#dn"); await p.click("#shut"); await p.evaluate(() => scrollTo(0, 0)); await p.click("#all"); await p.waitForTimeout(1500); o.saved = await p.evaluate(() => window.saved); o.note = await p.textContent("#note");
  }
  console.log(name, JSON.stringify(o), "errors:", errs.length ? errs.slice(0, 4) : "none"); await ctx.close();
}
await b.close(); srv.close();
