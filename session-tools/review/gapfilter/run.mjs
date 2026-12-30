globalThis.__FLANK_MODE = process.argv[2] || "full";
console.log("MODE", globalThis.__FLANK_MODE);
await import("./tests/standin.mjs");
