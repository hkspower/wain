// One game window, kept open: every script here connects to it instead of booting the game again.
import { createRequire } from "node:module";
const require = createRequire("/home/user/wain/package.json");
export const { chromium } = require("playwright-core");
export const PORT = Number(process.env.CDP ?? 9333);
export const connect = async () => {
  const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const page = b.contexts()[0].pages().find((p) => p.url().includes("localhost:3000")) ?? b.contexts()[0].pages()[0];
  page.setDefaultTimeout(600000);
  return { b, page };
};
