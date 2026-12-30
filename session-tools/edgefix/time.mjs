import { pathToFileURL } from "node:url";
await import(pathToFileURL(`${process.cwd()}/tests/lib/dom-stub.mjs`).href);
const t0 = performance.now();
await import(pathToFileURL(`${process.cwd()}/src/game/cars.ts`).href);
const ms = globalThis.__flankMs ?? [];
console.log(`import ${(performance.now() - t0).toFixed(0)} ms; flank fits ${ms.map((x) => x.toFixed(0)).join(",")} = ${ms.reduce((a, b) => a + b, 0).toFixed(0)} ms`);
