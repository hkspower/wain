import { PAINTS, deltaE } from "/home/user/wain/src/game/paints.ts";
const drop = ["paint-amber","paint-cobalt","paint-charcoal","paint-crimson","paint-jade","paint-pearl"];
const existing = PAINTS.filter((p) => !drop.includes(p.id)).map((p) => p.hex);
const cands: Record<string, number[]> = {
  amber:    [0xf5a623, 0xf0a030, 0xe89b1e, 0xf7b538, 0xe39a1f],
  cobalt:   [0x2550c4, 0x2a4fa0, 0x1f5fb0, 0x3556b8, 0x2b59c3],
  charcoal: [0x3a3f46, 0x3e434b, 0x353a42, 0x444a52, 0x30353c],
  crimson:  [0xa3122a, 0xb5152f, 0x9a0e2e, 0xc0243a, 0x8f0c28],
  jade:     [0x1f9a6a, 0x23a06e, 0x2aa878, 0x1a8f60, 0x2fb07c],
  pearl:    [0xf1ead8, 0xeee3c8, 0xece4cf, 0xf3eedf, 0xe8dfc9],
};
for (const [name, list] of Object.entries(cands)) {
  const row = list.map((h) => {
    let m = Infinity; for (const e of existing) m = Math.min(m, deltaE(h, e));
    return `#${h.toString(16).padStart(6,"0")}:${m.toFixed(1)}`;
  });
  console.log(name.padEnd(9), row.join("  "));
}
