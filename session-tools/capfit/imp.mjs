import { pathToFileURL } from "node:url";
await import(pathToFileURL(`${process.cwd()}/tests/lib/dom-stub.mjs`).href);
const t = performance.now();
await import(pathToFileURL(`${process.cwd()}/src/game/cars.ts`).href);
console.log((performance.now() - t).toFixed(0));
