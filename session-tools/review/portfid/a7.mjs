import "./tests/lib/dom-stub.mjs";
await import("./src/game/cars.ts");
console.log(JSON.stringify(globalThis.__passes));
