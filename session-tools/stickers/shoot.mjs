// shoot.mjs <list.json>: [{svg, png, w, h, bg?}] to PNG, transparent unless bg is given.
import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const list = JSON.parse(readFileSync(process.argv[2], "utf8")); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const page = await b.newPage({ deviceScaleFactor: 1 }); let k = 0;
for (const j of list) {
  await page.setViewportSize({ width: j.w, height: j.h });
  const s = j.html ?? readFileSync(j.svg, "utf8");
  await page.setContent(`<style>*{margin:0}html,body{background:${j.bg ?? "transparent"}}svg.one,body>svg{display:block;width:${j.w}px;height:${j.h}px}</style>${s}`);
  await page.screenshot({ path: j.png, omitBackground: !j.bg }); k++;
}
await b.close(); console.log(k, "pictures");
