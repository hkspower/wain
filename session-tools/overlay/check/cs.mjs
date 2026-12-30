import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const out = [];
for (const [path, want] of [["/en/coming-soon", "nine cars"], ["/coming-soon", "وتسع سيارات"]]) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const bad = [];
  p.on("pageerror", (e) => bad.push("pageerror " + e.message.slice(0, 120)));
  p.on("console", (m) => m.type() === "error" && bad.push("console " + m.text().slice(0, 120)));
  p.on("response", (r) => r.status() >= 400 && bad.push(r.status() + " " + r.url().slice(0, 120)));
  await p.goto("https://www.nightracergame.com" + path, { waitUntil: "load", timeout: 60000 });
  await p.waitForTimeout(2500);
  const text = await p.evaluate(() => document.body.innerText);
  out.push(`${path}: text has "${want}": ${text.includes(want)}; problems: ${bad.length ? bad.slice(0, 4).join(" | ") : "none"}`);
  await p.screenshot({ path: `${process.env.S}/overlay/check${path.replace(/\//g, "_")}.png` });
  await p.close();
}
console.log(out.join("\n"));
await b.close();
