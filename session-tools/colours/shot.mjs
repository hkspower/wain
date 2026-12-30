import { chromium } from "playwright-core";
import { existsSync } from "node:fs";
const exe = ["/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/usr/bin/chromium"].find((p) => existsSync(p));
const b = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 });
await p.goto("file://" + process.env.IN, { waitUntil: "load" });
await p.screenshot({ path: process.env.OUT, fullPage: true });
await b.close(); console.log("ok");
