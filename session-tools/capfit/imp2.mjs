import { pathToFileURL } from "node:url";
await import(pathToFileURL(`${process.cwd()}/tests/lib/dom-stub.mjs`).href);
await import(pathToFileURL(`${process.cwd()}/src/game/cars.ts`).href);
console.log(globalThis.__fitMs.map((x) => x.toFixed(1)).join(" "), "total", globalThis.__fitMs.reduce((a, b) => a + b, 0).toFixed(0), "ms");
