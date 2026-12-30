import { chromium } from "playwright-core";
const S = process.argv[2];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"], headless: true });
for (const [path, tag] of [["/en/explore","explore"],["/en/about","about"],["/en/places/kuwait-towers","place"],["/game","game"]]) for (const [w,h,t] of [[1280,900,"d"],[390,844,"m"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:3000" + path, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.cookie = "nr_cookie_notice=1; path=/"); await p.reload({ waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${S}/ux/${tag}-${t}.png`, fullPage: false });
  await p.close();
}
await b.close();
