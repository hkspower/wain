import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await p.goto("https://www.nightracergame.com/en/coming-soon", { waitUntil: "load", timeout: 60000 });
await p.waitForTimeout(2500);
await p.screenshot({ path: "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/overlay/check/en-coming-soon-390.png" });
await b.close();
console.log("shot ok");
