import http from "node:http";
const api = await import(process.argv[2] + "/api.ts");
const body = JSON.stringify((api.buildGameData ?? api.buildAll)());
http.createServer((q, r) => { r.setHeader("content-type", "application/json"); r.end(body); }).listen(3052, "127.0.0.1", () => console.log("up"));
setTimeout(() => process.exit(0), 90000);
