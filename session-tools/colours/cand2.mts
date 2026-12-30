import { PAINTS, deltaE } from "/home/user/wain/src/game/paints.ts";
const drop = ["paint-amber","paint-cobalt","paint-charcoal","paint-crimson","paint-jade","paint-pearl"];
const existing = PAINTS.filter((p) => !drop.includes(p.id)).map((p) => p.hex);
const cands: Record<string, number[]> = {
  rust:    [0xa84a2a, 0xb05a32, 0x9c4426, 0xb8643a, 0xa2502e],
  plum:    [0x3d1a4f, 0x4a2060, 0x35163f, 0x552a70, 0x421c58],
  steel:   [0x6e8192, 0x6a7d8e, 0x7b8c9b, 0x5f7286, 0x74879a],
  crimson: [0x9a0e2e, 0x8f0a2a, 0xa0163a, 0x980c34, 0xa81a3c],
  cobalt:  [0x1f5fb0, 0x1d62b8, 0x1a5aa6, 0x2166b8, 0x195fb4],
  lilac:   [0xc8a8e0, 0xd4b4ea, 0xbc9cd8, 0xcdb0e6, 0xb898d4],
};
for (const [name, list] of Object.entries(cands)) {
  const row = list.map((h) => {
    let m = Infinity; for (const e of existing) m = Math.min(m, deltaE(h, e));
    return `#${h.toString(16).padStart(6,"0")}:${m.toFixed(1)}`;
  });
  console.log(name.padEnd(9), row.join("  "));
}
