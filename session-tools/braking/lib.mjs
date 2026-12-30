import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
export const connect = async () => { const b = await chromium.connectOverCDP("http://127.0.0.1:9444", { timeout: 300000 }); const c = b.contexts()[0]; const page = c.pages().find((p) => p.url().includes("localhost:")) ?? c.pages()[0] ?? (await c.newPage()); page.setDefaultTimeout(900000); return { b, page }; };
