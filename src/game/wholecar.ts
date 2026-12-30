import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { assetUrl } from "./cdn";
import { BODY_EULER_ORDER, WHEEL_EULER_ORDER } from "./suspension";
import { wearWing } from "./wings";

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
  /** Three wheels: one on the centreline that steers, two behind that drive. The model names them
   *  wheel-front-centre, wheel-rear-right and wheel-rear-left. Said here rather than read off the
   *  file, because the engine takes the wheels array the moment the car is built. */
  trike?: boolean;
  /** The rear wing bought for it, in place of the model's own (wings.ts). */
  wing?: string;
  wingForged?: boolean;
  /** The game's own ground shadow: a dark lid the size of the body and a patch under every tyre
   *  ([x, z, size against the fleet's]). For a model that states its footprint. */
  groundShadow?: (width: number, length: number, tyres: ReadonlyArray<readonly [number, number, number]>) => { geo: THREE.PlaneGeometry; mat: THREE.MeshBasicMaterial };
}

/** What a model can say about itself that cannot be read off its meshes (glTF extras on its root
 *  node, written by tools/blender/build_demon_hunter.py). In the car's own units. */
interface WholeCarFacts {
  /** The lines the engine frames views and places light by: nose, tail, bonnet, dash. */
  dims?: Record<string, number | number[]>;
  /** Where the exhaust flames come out. */
  exhaustTips?: Array<[number, number, number]>;
  /** Where the two headlight beams start. */
  lampPositions?: Array<[number, number, number]>;
  /** A thin glowing line round each rim, in this colour. */
  rimLine?: number;
  /** Where the mounted cameras sit ("bumper", "bonnet", "cockpit"), for a car whose shape puts
   *  something in the way of the usual places. */
  viewPoints?: Record<string, [number, number, number]>;
  /** How bright the headlamp lenses burn (0.25 is what a model that says nothing gets). */
  lampGlow?: number;
  /** The body's width and length on the road, for the ground shadow. */
  footprint?: [number, number];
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
/** A three-wheeler's: the one that steers, then the two driven ones. */
const ORDER_TRIKE = ["wheel-front-centre", "wheel-rear-right", "wheel-rear-left"];

/** A wheel is built to be seen from one side: the other is an open barrel. One that stands on the
 *  centreline is seen from both, so it gets a second face, turned the other way, in the same tyre. */
function addFarFace(wheel: THREE.Group, far: THREE.Group): void {
  // Hidden rather than taken out: the authored wheel's lettering is fitted to the tyre beside it.
  far.traverse((o) => { if (o.userData.wheelPart === "tire") o.visible = false; });
  // The brakes glow and the spokes blur together: the engine drives one material and one mesh a wheel.
  const [hot, cold] = [wheel.userData.rotorMat, far.userData.rotorMat] as Array<THREE.Material | undefined>;
  if (hot && cold) far.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === cold) m.material = hot; });
  wheel.add(far);
  const [blur, farBlur] = [wheel.userData.blur, far.userData.blur] as Array<THREE.Mesh | undefined>;
  if (blur && farBlur) {
    farBlur.material = blur.material;
    blur.attach(farBlur);
    farBlur.visible = true;
  }
}

export function createWholeCar(colors: WholeCarColors): THREE.Group {
  const group = new THREE.Group();
  group.rotation.order = BODY_EULER_ORDER;
  // Spin, steer and camber are three writes on each wheel node; the order they compose in keeps the spin on the axle.
  const order = colors.trike ? ORDER_TRIKE : ORDER;
  const steered = colors.trike ? 1 : 2;
  const wheels: THREE.Group[] = order.map(() => { const w = new THREE.Group(); w.rotation.order = WHEEL_EULER_ORDER; return w; });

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
  group.userData.wheelPlan = { front: steered, wheelbase: 2.5, track: 1.5 };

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
      // What it was in the file, for whoever has to tell the bodywork from the lamps afterwards.
      const was = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      mesh.userData.surface = was.name;
      mesh.userData.twoSided = was.side === THREE.DoubleSide;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    // The wheels: each node is moved onto a wheel group at its own centre, so the group's
    // rotation.x is the spin and rotation.y the steer.
    let wheelR = 0;
    const centres: THREE.Vector3[] = [];
    const radii: number[] = [];
    order.forEach((name, i) => {
      const node = model.getObjectByName(name) as THREE.Mesh | undefined;
      if (!node) return;
      const box = new THREE.Box3().setFromObject(node);
      const c = box.getCenter(new THREE.Vector3());
      radii[i] = (box.max.y - box.min.y) / 2;
      wheelR = Math.max(wheelR, radii[i]);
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
        // A wheel on the centreline has no side of its own: it wears its right face, as cars.ts has it.
        const side = c.x < -0.05 ? -1 : 1;
        const gw = colors.makeWheel(side);
        gw.scale.setScalar((box.max.y - box.min.y) / 2 / GAME_TIRE_RADIUS);
        g.add(gw);
        if (Math.abs(c.x) < 0.05) addFarFace(gw, colors.makeWheel(-side));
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
    const rr = centres[steered], rl = centres[steered + 1];
    const axle = centres.slice(0, steered);
    if (rl && rr && axle.length === steered && axle.every(Boolean)) {
      group.userData.wheelPlan = {
        front: steered,
        wheelbase: axle.reduce((z, c) => z + c.z, 0) / steered - (rl.z + rr.z) / 2,
        track: Math.abs((rl.x - rr.x)),
      };
    }
    // Tyres of different sizes roll at different rates: each says how big it is against wheelR
    // (spinWheels). And the nose tyre of a three-wheeler stands out past the nose, so it is not part
    // of the length the card publishes.
    if (colors.trike) {
      wheels.forEach((w, i) => { if (radii[i] && wheelR > 0) w.userData.rMul = radii[i] / wheelR; });
      wheels[0].userData.lengthExempt = true;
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
    // A wing the model keeps as a part of its own: the engine tilts it, up as an airbrake (aero.ts).
    const wing = model.getObjectByName("wing");
    if (wing) group.userData.wing = wing;
    if (colors.wing) wearWing(group, { wing: colors.wing, wingForged: colors.wingForged, whole: colors.whole });
    // What the model says for itself, over what was guessed from its box: a tall wing would put the
    // bonnet camera through the roof.
    let facts: WholeCarFacts | undefined;
    model.traverse((o) => { facts ??= o.userData.facts as WholeCarFacts | undefined; });
    if (facts) {
      if (facts.dims) group.userData.dims = { ...group.userData.dims, ...facts.dims };
      if (facts.viewPoints) group.userData.viewPoints = facts.viewPoints;
      if (facts.lampGlow !== undefined) headMat.emissiveIntensity = facts.lampGlow;
      if (facts.footprint && colors.groundShadow) {
        const { geo, mat } = colors.groundShadow(facts.footprint[0], facts.footprint[1], centres.map((c, i) => [c.x, c.z, radii[i] / GAME_TIRE_RADIUS] as const));
        contact.geometry.dispose();
        contact.material.map?.dispose();
        contact.material.dispose();
        contact.geometry = geo;
        contact.material = mat;
      }
      if (facts.lampPositions) group.userData.lampPositions = facts.lampPositions.map((p) => new THREE.Vector3(...p));
      if (facts.exhaustTips) group.userData.exhaustTips = facts.exhaustTips.map((p) => new THREE.Vector3(...p));
      if (facts.rimLine !== undefined) {
        // On the wheel itself, so it steers and leans with it. Both faces, where both are seen.
        const mat = new THREE.MeshStandardMaterial({ color: 0x4a0602, emissive: facts.rimLine, emissiveIntensity: 0.55, roughness: 0.4 });
        const ring = new THREE.TorusGeometry(0.2205, 0.0026, 6, 48);
        for (const [i, w] of wheels.entries()) {
          const r = radii[i] ?? 0;
          if (!(r > 0)) continue;
          const faces = Math.abs(w.position.x) < 0.05 ? [1, -1] : [Math.sign(w.position.x)];
          for (const face of faces) {
            const line = new THREE.Mesh(ring, mat);
            line.rotation.y = Math.PI / 2;
            line.scale.setScalar(r / GAME_TIRE_RADIUS);
            line.position.x = face * 0.151 * (r / GAME_TIRE_RADIUS);
            w.add(line);
          }
        }
      }
    }
    group.userData.wholeCarVerdict = "loaded";
    // The engine hung its cameras and lamps on this car before any of it had arrived.
    (group.userData.onWholeCar as (() => void) | undefined)?.();
  };
  if (ready.has(colors.whole)) build(ready.get(colors.whole) ?? null);
  else void fetchModel(colors.whole).then(build);
  return group;
}
