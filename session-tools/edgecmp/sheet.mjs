import { chromium } from "/home/user/wain/node_modules/playwright-core/index.mjs";
import { readdirSync, writeFileSync } from "node:fs";
const S = process.argv[2], view = process.argv[3], per = +process.argv[4] || 6, scale = +process.argv[5] || 1;
const ids = readdirSync(`${S}/${process.env.AFTER || "standalone_after"}`).filter((f) => f.endsWith(`-${view}.png`)).map((f) => f.replace(`-${view}.png`, "")).sort();
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--allow-file-access-from-files"] });
for (let p = 0; p * per < ids.length; p++) {
  const rows = ids.slice(p * per, (p + 1) * per).map((id) => `<tr><th>${id}</th><td><img src="file://${S}/${process.env.BEFORE || "standalone"}/${id}-${view}.png"></td><td><img src="file://${S}/${process.env.AFTER || "standalone_after"}/${id}-${view}.png"></td></tr>`).join("");
  const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#111;color:#eee;font:14px system-ui}table{border-collapse:collapse}th{writing-mode:vertical-rl;transform:rotate(180deg);padding:4px;font-weight:600}td{padding:3px}img{width:520px;display:block}.h th{writing-mode:horizontal-tb;transform:none;font-size:16px;padding:6px}</style><table><tr class=h><th></th><th>before (old flank)</th><th>after (flank cut like the shipped body)</th></tr>${rows}</table>`;
  const file = `${S}/edgecmp/${view}-${p + 1}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: 1100, height: 400 }, deviceScaleFactor: scale });
  await page.goto(`file://${file}`);
  await page.waitForLoadState("load");
  await page.screenshot({ path: `${S}/edgecmp/${view}-${p + 1}${scale > 1 ? "@2x" : ""}.png`, fullPage: true });
  await page.close();
}
await browser.close();
console.log(ids.length, "cars");
