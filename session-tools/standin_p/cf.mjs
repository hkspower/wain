import { build, measure, BODIES } from "./model.mjs";
const variants = {
  base: {},
  stepped: { smooth: false },
  noPlan: { plan: 0 },
  noTuck: { tuck: 0 },
  loGlobal: { loGlobal: true },
  loGlobalNoPlan: { loGlobal: true, plan: 0 },
  roofOnly: { tuck: 0, plan: 0 },
  none: { tuck: 0, plan: 0, roof: 0 },
};
const styles = process.argv[2] ? process.argv[2].split(",") : Object.keys(BODIES);
const vs = process.argv[3] ? process.argv[3].split(",") : Object.keys(variants);
console.log("style  ", vs.map((v) => v.padStart(15)).join(""));
for (const st of styles) {
  const row = [];
  for (const v of vs) {
    const { geo } = build(st, { override: variants[v] });
    row.push(((measure(geo).edgeM * 1000).toFixed(0) + " mm").padStart(15));
  }
  console.log(st.padEnd(7), row.join(""));
}
