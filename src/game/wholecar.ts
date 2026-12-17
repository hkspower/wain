import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { assetUrl } from "./cdn";
import { BODY_EULER_ORDER, WHEEL_EULER_ORDER } from "./suspension";

/**
 * A car that is a finished model rather than a profile plus trim.
 *
 * Every other car here is a lofted shell with lamps, grille, mirrors and kit
 * hung off per-style anchor numbers (cars.ts). A model that comes with its own
 * lamps, bumpers and mirrors cannot be fitted to those, so it takes its own
 * path: the file IS the car, its four wheels are separate nodes so the engine
 * can spin and steer them, and the game still decides the colours (paint,
 * glass, lamps) by the material names the file carries.
 *
 * It returns synchronously with the same contract createCar gives the engine
 * (the wheels array, wheelPlan, wheelR, the lamp materials the engine drives),
 * filled in as soon as the file arrives. Until then the car is an empty
 * group of four empty wheels: it drives, it just is not drawn.
 */

export interface WholeCarColors {
  /** File under public/models, without the extension: "whole-supra". */
  whole: string;
  /** Paint colour, 0xRRGGBB. */
  body: number;
  lengthM?: number;
  name?: string;
  /** Builds one of the game's own wheels for a side (+1 / -1), to stand in for the model's
   *  wheel. Left out, the model keeps the wheels it came with. */
  makeWheel?: (side: number) => THREE.Group;
  /** Called once the wheels are in place, with the car's group (for the authored-wheel upgrade). */
  onWheels?: (group: THREE.Group) => void;
}

/** The game wheel's tyre radius before scaling (cars.ts TIRE_RADIUS). */
const GAME_TIRE_RADIUS = 0.375;

const files = new Map<string, Promise<THREE.Group | null>>();
/** Models that have already arrived. A car built from one of these is complete the moment
 *  createWholeCar returns, so a rival spawned mid-race does not spend a frame invisible. */
const ready = new Map<string, THREE.Group | null>();

function fetchModel(file: string): Promise<THREE.Group | null> {
  let p = files.get(file);
  if (!p) {
    p = new Promise((resolve) => {
      new GLTFLoader().load(
        assetUrl(`/models/${file}.glb`),
        (gltf) => { ready.set(file, gltf.scene); resolve(gltf.scene); },
        undefined,
        () => { ready.set(file, null); resolve(null); }
      );
    });
    files.set(file, p);
  }
  return p;
}

/** The wheels' places in the engine's order: the two steering wheels first (the
 *  one on the -X side, then +X), then the two driven ones. */
const ORDER = ["wheel-front-right", "wheel-front-left", "wheel-rear-right", "wheel-rear-left"];

export function createWholeCar(colors: WholeCarColors): THREE.Group {
  const group = new THREE.Group();
  group.rotation.order = BODY_EULER_ORDER;
  // Spin, steer and camber are three writes on each wheel node; the order they compose in keeps the spin on the axle.
  const wheels: THREE.Group[] = ORDER.map(() => { const w = new THREE.Group(); w.rotation.order = WHEEL_EULER_ORDER; return w; });

  // A contact shadow under the car, as every other car has. Without it a whole-model car floats:
  // the wheels meet the road, but nothing darkens the tarmac where they touch it.
  const len = colors.lengthM ?? 4.5;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const cx = cv.getContext("2d");
  if (cx) {
    const g = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, "rgba(0,0,0,0.85)");
    g.addColorStop(0.6, "rgba(0,0,0,0.45)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    cx.fillStyle = g;
    cx.fillRect(0, 0, 128, 128);
  }
  const shadowTex = new THREE.CanvasTexture(cv);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, len * 1.12),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9 })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.035;
  contact.userData.noShadow = true;
  group.add(contact);
  group.userData.contact = contact;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colors.body, metalness: 0.35, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xf2ead2, emissive: 0xfff2cc, emissiveIntensity: 0.25, roughness: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7a0606, emissive: 0xff1a10, emissiveIntensity: 0.35, roughness: 0.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1118, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.55,
  });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.65, metalness: 0 });

  group.userData.wheels = wheels;
  group.userData.bodyMat = bodyMat;
  group.userData.headMat = headMat;
  group.userData.tailMat = tailMat;
  group.userData.tailCoreMat = tailMat;
  group.userData.headGlowMats = [] as THREE.SpriteMaterial[];
  group.userData.tailGlowMats = [] as THREE.MeshBasicMaterial[];
  group.userData.reflectMats = [] as THREE.Material[];
  group.userData.lampPositions = [new THREE.Vector3(-0.62, 0.62, 1.9), new THREE.Vector3(0.62, 0.62, 1.9)];
  group.userData.envScale = 1;
  group.userData.wheelR = 0.33;
  group.userData.lengthM = colors.lengthM ?? 4.5;
  group.userData.wholeCar = colors.whole;
  group.userData.wheelPlan = { front: 2, wheelbase: 2.5, track: 1.5 };

  const build = (src: THREE.Group | null) => {
    if (!src) {
      group.userData.wholeCarVerdict = "file missing or unreadable";
      return;
    }
    const model = src.clone(true);
    model.updateMatrixWorld(true);
    // Colours by name: the game decides what each surface looks like.
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const swap = (m: THREE.Material): THREE.Material => {
        const n = m.name.split(".")[0];
        if (n === "paint") return bodyMat;
        if (n === "glass") return glassMat;
        if (n === "tire") return tyreMat;
        if (n === "headlamp-lens") return headMat;
        if (n === "taillamp-lens") return tailMat;
        return m;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    // The wheels: each node is moved onto a wheel group at its own centre, so the group's
    // rotation.x is the spin and rotation.y the steer.
    let wheelR = 0;
    const centres: THREE.Vector3[] = [];
    ORDER.forEach((name, i) => {
      const node = model.getObjectByName(name) as THREE.Mesh | undefined;
      if (!node) return;
      const box = new THREE.Box3().setFromObject(node);
      const c = box.getCenter(new THREE.Vector3());
      wheelR = Math.max(wheelR, (box.max.y - box.min.y) / 2);
      centres[i] = c;
      const g = wheels[i];
      g.position.copy(c);
      // The engine's suspension remembers each wheel's rest height the first time it sees the
      // wheel (applySuspension, restY). If that was before this file arrived it remembered 0 and
      // would hold the wheel a radius under the road, so the true rest height is stated here.
      g.userData.restY = c.y;
      node.removeFromParent();
      if (colors.makeWheel) {
        // One of the game's wheels in place of the model's, scaled to the same tyre size,
        // so each car wears its own rim design and finish.
        const side = c.x > 0 ? 1 : -1;
        const gw = colors.makeWheel(side);
        gw.scale.setScalar((box.max.y - box.min.y) / 2 / GAME_TIRE_RADIUS);
        g.add(gw);
        if (gw.userData.rotorMat) g.userData.rotorMat = gw.userData.rotorMat;
        if (gw.userData.blur) g.userData.blur = gw.userData.blur;
      } else {
        node.position.set(0, 0, 0);
        node.rotation.set(0, 0, 0);
        node.scale.set(1, 1, 1);
        g.add(node);
      }
    });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    for (const g of wheels) group.add(g);
    colors.onWheels?.(group);
    group.add(model);
    // Facts the engine reads about the car.
    if (wheelR > 0) group.userData.wheelR = wheelR;
    const fl = centres[1], fr = centres[0], rl = centres[3], rr = centres[2];
    if (fl && fr && rl && rr) {
      group.userData.wheelPlan = {
        front: 2,
        wheelbase: (fl.z + fr.z) / 2 - (rl.z + rr.z) / 2,
        track: Math.abs((rl.x - rr.x)),
      };
    }
    const H = box.max.y - box.min.y;
    group.userData.dims = {
      nose: box.max.z, tail: box.min.z, roof: [(box.max.z + box.min.z) / 2 - 0.3, box.max.y],
      noseTopY: 0.5 * H, grilleY: 0.32 * H, beltY: 0.68 * H, hoodY: 0.6 * H, tailY: 0.55 * H, deckY: 0.66 * H,
      mirror: [0.03, 0.72 * H, 0.35], dashY: 0.72 * H, wiperZ: 0.45, bPillar: [0.8, 0.85 * H, -0.5], creaseY: 0.5 * H,
    };
    // The lamps: where the lens meshes actually are.
    const lamps: THREE.Vector3[] = [];
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (mats.includes(headMat)) {
        const b = new THREE.Box3().setFromObject(m);
        lamps.push(new THREE.Vector3(b.min.x, (b.min.y + b.max.y) / 2, b.max.z), new THREE.Vector3(b.max.x, (b.min.y + b.max.y) / 2, b.max.z));
      }
    });
    if (lamps.length >= 2) group.userData.lampPositions = lamps;
    group.userData.wholeCarVerdict = "loaded";
  };
  if (ready.has(colors.whole)) build(ready.get(colors.whole) ?? null);
  else void fetchModel(colors.whole).then(build);
  return group;
}
