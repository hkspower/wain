import { chromium } from "/home/user/wain/node_modules/playwright-core/index.mjs";
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const opts = { executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] };
if (proxy) opts.proxy = { server: proxy };
const browser = await chromium.launch(opts);
const page = await browser.newPage();
const resp = await page.goto("https://www.nightracergame.com/", { waitUntil: "domcontentloaded", timeout: 120000 }).catch((e) => ({ err: e.message }));
if (resp?.err) console.log("ERR", resp.err.slice(0, 300));
else { console.log("status", resp.status(), JSON.stringify(resp.headers()).slice(0, 600)); console.log((await resp.text()).slice(0, 400)); }
await browser.close();
