// pick.mjs x,y ...: what is under these pixels of the last picture (1600x900), nearest first.
import { connect } from "./lib.mjs";
const { page } = await connect();
const r = await page.evaluate((pts) => {
  const e = window.__grnEngine, T = window.__grnThree, rc = new T.Raycaster(); rc.camera = e.camera; e.camera.updateMatrixWorld(true);
  const b = e.carBody; b.updateMatrixWorld(true); const list = []; e.playerMesh.traverse((o) => { if (o.isMesh || o.isSprite) list.push(o); }); (e.lampRig?.traverse ?? (() => {})).call(e.lampRig, (o) => { if (o.isMesh || o.isSprite) list.push(o); });
  return pts.map(([x, y]) => { rc.setFromCamera(new T.Vector2((x / 1600) * 2 - 1, 1 - (y / 900) * 2), e.camera); return rc.intersectObjects(list, false).slice(0, 4).map((h) => `${h.object.type} ${h.object.name || "-"} [${h.object.material?.name || h.object.material?.type}] part ${h.object.userData.wheelPart ?? "-"} at ${b.worldToLocal(h.point.clone()).toArray().map((v) => v.toFixed(2))}`); });
}, process.argv.slice(2).map((p) => p.split(",").map(Number)));
r.forEach((x, i) => console.log(process.argv[2 + i], "\n   " + x.join("\n   "))); process.exit(0);
