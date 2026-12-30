import "/home/user/wain/tests/lib/dom-stub.mjs";
const t0 = performance.now();
await import(process.env.PATCH + "/src/game/cars.ts");
console.log("import", (performance.now() - t0).toFixed(0), "ms");
