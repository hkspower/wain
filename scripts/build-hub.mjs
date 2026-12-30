// The hub as one file, for a server that has nothing but Node on it.
//
//   node scripts/build-hub.mjs <out.mjs>          (needs esbuild: ESBUILD=/path/to/esbuild/lib/main.js)
//
// The public cruise and nothing else: the lobby, chat, crews, duels, invites
// and the status page. The operator panel, the shop's switches and the
// Postgres backend are not in the file at all, so no setting can turn them
// on. It needs one package beside it: ws.
import { pathToFileURL } from "node:url";
import { statSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const out = process.argv[2] ?? "hub.mjs";
const { build } = await import(process.env.ESBUILD ? pathToFileURL(process.env.ESBUILD).href : "esbuild");
await build({
  entryPoints: ["server/hub-server.mjs"], outfile: out, bundle: true, minify: true, platform: "node", format: "esm", target: "node22", legalComments: "none",
  define: { "process.env.HUB_ADMIN": '"off"', "process.env.DATABASE_URL": "undefined", "process.env.BACKEND_PGLITE": "undefined" },
  external: ["ws", "./backend/index.mjs"],
  plugins: [{ name: "public-only", setup(b) {
    // What the panel, the shop's switches and the price list would have answered.
    const none = { "admin-panel": "export const loginPage=0,setupPage=0,dashboardPage=0;", "admin-auth": "export const can=()=>false,createAdminAuth=()=>({flush(){},hasAccounts:()=>true,size:0});",
      "car-availability": "export const ALWAYS_ON=[],availability={list:()=>[]};", "car-tuning": "export const TUNABLE={},tuning={all:()=>({})};", catalogue: "export const loadCatalogue=()=>({cars:new Map(),parts:new Map()});" };
    b.onResolve({ filter: /(admin-panel|admin-auth|car-availability|car-tuning|catalogue)\.mjs$/ }, (a) => ({ path: a.path.match(/([\w-]+)\.mjs$/)[1], namespace: "none", sideEffects: false }));
    b.onLoad({ filter: /.*/, namespace: "none" }, (a) => ({ contents: none[a.path] }));
  } }],
});
console.log(out, statSync(out).size, "bytes, sha256", createHash("sha256").update(readFileSync(out)).digest("hex"));
