export async function resolve(s, c, n) { if (s === "playwright-core") return { url: new URL("./page.mjs", import.meta.url).href, shortCircuit: true }; return n(s, c); }
