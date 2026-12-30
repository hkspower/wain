import "../../../../../home/user/wain/tests/lib/dom-stub.mjs";
const { createCar, rimScaleFor, TIRE_RADIUS } = await import("/home/user/wain/src/game/cars.ts");
const rows = [["zx",{style:"zx"}],["gtr",{style:"gtr"}],["super",{style:"super"}],["falcon(zx,20)",{style:"zx",rimInch:20}],["s8(super,21)",{style:"super",rimInch:21}],["demon",{style:"gtr",livery:"demon"}]];
for (const [name, extra] of rows) {
  const colors = { body: 0x3355aa, kit: "sport", ...extra };
  const k = rimScaleFor(colors);
  const g = createCar(colors);
  let wheel = null;
  g.traverse((o) => { if (!wheel && o.userData?.spokes !== undefined && o.children?.length) wheel = o; });
  const radii = {};
  for (const m of wheel.children) {
    const part = m.userData.wheelPart; if (!part || !m.geometry) continue;
    const p = m.geometry.attributes.position; let max = 0, min = 1e9;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getY(i), p.getZ(i)); max = Math.max(max, r); min = Math.min(min, r); }
    radii[part] = [min.toFixed(3), max.toFixed(3)];
  }
  console.log(name.padEnd(14), "k", k, "spokes", wheel.userData.spokes, "tire", radii.tire, "alloy max", radii.alloy?.[1], "lugs", radii.lugs?.join("-"));
}
console.log("TIRE_RADIUS", TIRE_RADIUS);
