const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 900, height: 520 } })).newPage();
  p.setDefaultTimeout(400000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 400000 });
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night" }));
  });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 400000 });
  await p.waitForTimeout(3500);
  const out = await p.evaluate(async () => {
    const THREE = window.__grnThree;
    const e = window.__grnEngine;
    e.setPaused(true);
    e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.timeHours = 2.5;
    e.world.setTimeOfDay(2.5); e.applyDaylight(); e.setExposure(0, false);
    const m = 587;
    const park = () => {
      const away = e.track.wrap(m + e.track.length / 2);
      for (const t of e.traffic) t.s = away;
      if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
      e.player.s = m; e.player.lat = 0; e.player.speed = 0;
    };
    park();
    for (let i = 0; i < 40; i++) { e.update(1 / 60); park(); }
    for (let i = 0; i < 4; i++) e.composer.render();
    const W = e.renderer.domElement.clientWidth, H = e.renderer.domElement.clientHeight;
    const cam = e.camera;
    const cvs = document.createElement("canvas"); cvs.width = W; cvs.height = H;
    const ctx = cvs.getContext("2d");
    const grab = () => { ctx.drawImage(e.renderer.domElement, 0, 0, W, H); return ctx.getImageData(0, 0, W, H).data; };
    const box = new THREE.Box3().setFromObject(e.playerMesh);
    const c = box.getCenter(new THREE.Vector3());
    const roofY = box.max.y;
    const roofWorld = new THREE.Vector3(c.x, roofY, c.z).project(cam);
    const roofRow = (1 - roofWorld.y) / 2 * H;
    const rows = [];
    for (const side of [1, -1]) for (const sev of [1, 3]) for (const age of [0.05, 0.18, 0.4]) {
      park();
      let s = 12345;
      const rnd = Math.random;
      Math.random = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      e.spawnSparks(side, sev);
      Math.random = rnd;
      e.sparkFx.update(age, { gravity: 17, drag: 0.7, bounce: 0.42, groundY: 0.03 });
      // world heights of every live spark
      const pos = e.sparkFx.points.geometry.getAttribute("position").array;
      let maxY = -1e9, topRowWorld = 1e9, n = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const y = pos[i + 1];
        if (y < -1000) continue;
        n++;
        if (y > maxY) maxY = y;
        const v = new THREE.Vector3(pos[i], y, pos[i + 2]).project(cam);
        const row = (1 - v.y) / 2 * H;
        if (row < topRowWorld) topRowWorld = row;
      }
      // pixels: sparks on minus sparks off
      e.sparkFx.points.visible = true;
      for (let k = 0; k < 3; k++) e.composer.render();
      const on = grab();
      e.sparkFx.points.visible = false;
      for (let k = 0; k < 3; k++) e.composer.render();
      const off = grab();
      let topPx = null;
      for (let y = 0; y < H && topPx === null; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const dOn = on[i] + on[i + 1] + on[i + 2], dOff = off[i] + off[i + 1] + off[i + 2];
          if (dOn - dOff > 60) { topPx = y; break; }
        }
      }
      e.sparkFx.points.visible = true;
      e.sparkFx.update(9, { gravity: 17, drag: 0.7, bounce: 0.42, groundY: 0.03 });
      rows.push({ side, sev, age, alive: n, roofRow: Math.round(roofRow), topPxRow: topPx, topSparkRow: Math.round(topRowWorld), maxSparkY: +maxY.toFixed(3), roofY: +roofY.toFixed(3), aboveRoofM: +(maxY - roofY).toFixed(3) });
    }
    return { W, H, rows };
  });
  console.log(`screen ${out.W}x${out.H}`);
  for (const r of out.rows) console.log(JSON.stringify(r));
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 400)); process.exit(1); });
