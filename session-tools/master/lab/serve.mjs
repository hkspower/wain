// Serves the game's own TypeScript as browser modules, from two trees, plus its audio files.   node serve.mjs <port>
import http from "node:http"; import { readFileSync, existsSync } from "node:fs"; import { createRequire } from "node:module"; import { join } from "node:path";
const ts = createRequire("/home/user/wain/package.json")("typescript"), M = new URL("..", import.meta.url).pathname, TREE = { before: M + "src-before/", after: M + "repo/src/", horns: M + "horns/src/" };
const js = (t) => ts.transpileModule(t, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false } }).outputText;
http.createServer((q, r) => { const u = new URL(q.url, "http://x"), p = decodeURIComponent(u.pathname); const send = (b, t) => { r.writeHead(200, { "content-type": t, "cache-control": "no-store" }); r.end(b); };
  if (p === "/") return send(`<!doctype html><meta charset=utf-8><script type="importmap">{"imports":{"three":"/three/three.module.js"}}</script><script>window.process={env:{NODE_ENV:"development"}}</script><body>`, "text/html");
  if (p.startsWith("/three/")) return send(readFileSync("/home/user/wain/node_modules/three/build/" + p.slice(7)), "text/javascript");
  const m = p.match(/^\/src\/(before|after|horns)\/(.*)$/); if (m) { const f = [m[2], m[2] + ".ts", m[2] + ".tsx"].map((x) => TREE[m[1]] + x).find((x) => existsSync(x) && /\.\w+$/.test(x)); if (f) return send(js(readFileSync(f, "utf8")).replace(/from "@\//g, `from "/src/${m[1]}/`), "text/javascript"); }
  if (p.startsWith("/score/")) { const f = M + p.slice(1); if (existsSync(f)) return send(readFileSync(f), "application/json"); }
  const f = join(M, "repo/public", p); if (existsSync(f) && !f.endsWith("/")) return send(readFileSync(f), f.endsWith(".json") ? "application/json" : "audio/mpeg"); r.writeHead(404); r.end(); }).listen(+process.argv[2]);
