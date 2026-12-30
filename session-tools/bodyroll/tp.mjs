import ts from "/home/user/wain/node_modules/typescript/lib/typescript.js"; import { readFileSync } from "node:fs";
for (const jsx of [undefined, 4]) { const o = ts.transpileModule(readFileSync("src/game/lowbeam.ts","utf8"), { compilerOptions: { module: 99, target: 9, jsx } }).outputText; const i = o.indexOf("LOW_BEAM ="); console.log(JSON.stringify(o.slice(i, i+300))); }
