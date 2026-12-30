import { CARS } from "/home/user/wain/src/game/mods.ts";
// Proposed: the seven paid new-body cars priced on a curve through jahra (2.4 -> 6000) and the GTR (9.9 -> 240000).
const NEW = { "zeta-300-gtr": 240000, "sahara-v12": 70500, "falcon-720": 65000, "kaiju-r": 73500, "zeta-300": 27500, "hawally-2t": 22500, "jahra-pickup": 6000 };
function rho(prices) {
  const priced = CARS.filter((c) => prices(c) > 0);
  const byPrice = [...priced].sort((a, b) => prices(b) - prices(a)).map((c) => c.id);
  const byTime = [...priced].sort((a, b) => a.zeroTo100s - b.zeroTo100s).map((c) => c.id);
  const rp = new Map(byPrice.map((id, i) => [id, i])), rt = new Map(byTime.map((id, i) => [id, i]));
  const n = priced.length; let d2 = 0;
  for (const c of priced) d2 += (rp.get(c.id) - rt.get(c.id)) ** 2;
  const moved = priced.filter((c) => Math.abs(rp.get(c.id) - rt.get(c.id)) >= 2).map((c) => `${c.id}(${Math.abs(rp.get(c.id) - rt.get(c.id))})`);
  return { rho: 1 - (6 * d2) / (n * (n * n - 1)), n, moved };
}
console.log("current ", JSON.stringify(rho((c) => c.price)));
console.log("proposed", JSON.stringify(rho((c) => (c.id in NEW ? NEW[c.id] : c.price))));
