import { WebSocket } from "/home/user/wain/node_modules/ws/wrapper.mjs"; import { spawn } from "node:child_process";
const hub = spawn(process.execPath, [process.argv[2]], { env: { ...process.env, HUB_PORT: "8941", HUB_LEDGER: "/tmp/claude-0/idle-ledger.json", HUB_ADMIN: "off", HUB_TRUST_PROXY: "1" }, stdio: "ignore" }); await new Promise(r => setTimeout(r, 1500));
const ws = new WebSocket("wss://127.0.0.1:8943/live", { headers: { Host: "www.nightracergame.com" }, servername: "www.nightracergame.com", rejectUnauthorized: false }); const t = Date.now(); let closed = null;
ws.on("open", () => ws.send(JSON.stringify({ t: "join", name: "Idle", pid: "x1", code: "" }))); ws.on("close", (c) => (closed = [c, Date.now() - t])); ws.on("error", (e) => console.log("error", e.message));
await new Promise(r => setTimeout(r, 150000)); console.log(closed ? "CLOSED " + closed : "still open after 150 s with nobody touching it"); hub.kill(); process.exit(0);
