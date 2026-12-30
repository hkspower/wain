import { chromium } from "playwright-core";
const S = process.argv[2];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"], headless: true });
for (const [path, tag] of [["/", "ar"], ["/en", "en"]]) for (const [w,h,t] of [[1280,900,"d"],[390,844,"m"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:3000" + path, { waitUntil: "load" }); await p.waitForTimeout(2000);
  await p.evaluate(() => document.cookie = "nr_cookie_notice=1; path=/");
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(1500);
  if (t === "d") console.log(tag, await p.evaluate(() => [...document.querySelectorAll(".site-h")].slice(0,4).map(e => getComputedStyle(e).fontStyle + "/" + getComputedStyle(e).lineHeight).join(" | ")));
  await p.screenshot({ path: `${S}/type/${tag}-${t}.png`, fullPage: true });
  const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  console.log(tag, t, "overflow", over);
  await p.close();
}
await b.close();
