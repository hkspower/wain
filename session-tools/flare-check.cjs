const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
  const page = await b.newPage({ viewport: { width: 900, height: 520 } });
  page.setDefaultTimeout(600000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnBuildCar && !!window.__grnShowroom, null, { timeout: 600000 });
  const out = await page.evaluate(() => {
    const T = window.__grnThree;
    const res = [];
    for (const id of ["zeta-300-gtr", "storm-s8", "kaiju-r"]) {
      const t = window.__grnShowroom.tuneFor(id);
      const g = window.__grnBuildCar({ body: t.paint, style: t.bodyStyle, kit: t.kit, trike: t.trike });
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        if (!o.isMesh || !o.userData.archFlare) return;
        const geo = o.geometry, pos = geo.attributes.position, idx = geo.index;
        let out = 0, inn = 0;
        const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3();
        for (let i = 0; i < idx.count; i += 3) {
          A.fromBufferAttribute(pos, idx.getX(i)); B.fromBufferAttribute(pos, idx.getX(i + 1)); C.fromBufferAttribute(pos, idx.getX(i + 2));
          const n = new T.Vector3().subVectors(B, A).cross(new T.Vector3().subVectors(C, A));
          const cen = A.clone().add(B).add(C).multiplyScalar(1 / 3);
          // outward = away from the arch axis in the y-z plane, and away from the car centre in x
          const side = Math.sign(o.position.x);
          const outward = new T.Vector3(side * 0.6, cen.y, cen.z).normalize();
          if (n.dot(outward) > 0) out++; else inn++;
        }
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        res.push({ car: id, x: +o.position.x.toFixed(2), z: +o.position.z.toFixed(2), outward: out, inward: inn, matSide: mat.side });
      });
    }
    return res;
  });
  for (const r of out) console.log(JSON.stringify(r));
  await b.close();
})();
