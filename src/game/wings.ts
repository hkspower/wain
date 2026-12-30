import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { assetUrl } from "./cdn";
import { WINGS } from "./wingset";
import {
  BODY, GLASS, LEFT_BEHIND, Skin, UNDER, findSeat, fitWing, isWingNode, surfaceKind,
  type Fit, type Seat, type WingModel, type WingPart,
} from "./wingfit";

// A bought rear wing, on the car.
//
// All eight are one small file (public/models/wings.glb, made by
// tools/blender/build_wings.py), fetched the first time any car on the road
// wears one and never otherwise. wingfit.ts works out where it stands; this
// file reads the car for it, takes the car's own wing off, and hangs up what
// comes back. Until the file has arrived, and if it never does, the car keeps
// the wing it was built with.

interface WingFile {
  models: Map<string, WingModel>;
  materials: Map<string, THREE.Material>;
}

let file: Promise<WingFile | null> | null = null;

function wingFile(): Promise<WingFile | null> {
  file ??= new Promise((resolve) => {
    new GLTFLoader().load(
      assetUrl("/models/wings.glb"),
      (gltf) => resolve(readWings(gltf.scene)),
      undefined,
      () => {
        file = null; // asked for again by the next car: a dropped connection is not for ever
        resolve(null);
      }
    );
  });
  return file;
}

/** The parts of every wing, out of the loaded file. */
function readWings(scene: THREE.Group): WingFile {
  scene.updateMatrixWorld(true);
  const models = new Map<string, WingModel>();
  const materials = new Map<string, THREE.Material>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshPhysicalMaterial;
    if (!materials.has(mat.name)) materials.set(mat.name, dress(mat));
    // A mesh of one surface is the role's own node; one of several is a child of it.
    const node = mesh.userData.role ? mesh : mesh.parent;
    const role = node?.userData.role as WingPart["role"] | undefined;
    const home = node?.parent;
    if (!role || !home) return;
    let m = models.get(home.name);
    if (!m) models.set(home.name, (m = { ...(home.userData as Omit<WingModel, "parts" | "name">), name: home.name, parts: [] }));
    m.parts.push({
      role, material: mat.name,
      position: plain(mesh.geometry.getAttribute("position")),
      normal: plain(mesh.geometry.getAttribute("normal")),
      uv: plain(mesh.geometry.getAttribute("uv")),
      index: mesh.geometry.index!.array,
    });
  });
  return { models, materials };
}

/** Stored small, used as ordinary numbers. */
function plain(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
  return out;
}

/** The cloth is finer than a pixel from most places it is seen from. Read
 *  along the blade as well as across it, it goes to an even grey sheen there
 *  instead of crawling. */
function dress(mat: THREE.MeshPhysicalMaterial): THREE.Material {
  for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 8;
  mat.envMapIntensity = mat.name === "wing-alu" ? 1.2 : 1.35;
  return mat;
}

/** What one wing on one body came to, so the second car of a kind costs nothing. */
const fitted = new Map<string, { fit: Fit; meshes: Array<{ material: string; moving: boolean; geo: THREE.BufferGeometry }> } | null>();
/** The last body measured: a shop trying eight wings on one car reads it once. */
let read: { body: string; skin: Skin; seat: Seat } | null = null;

/** The car's body as wingfit.ts asks for it: triangles in metres, and what each one is. */
function skinOf(group: THREE.Group, whole: string | undefined): Skin {
  group.updateMatrixWorld(true);
  const home = group.matrixWorld.clone().invert();
  const size = new THREE.Matrix4().makeScale(group.scale.x, group.scale.y, group.scale.z);
  const wheels = new Set<THREE.Object3D>(group.userData.wheels as THREE.Object3D[]);
  const tri: number[] = [], kind: number[] = [];
  const necks = whole ? LEFT_BEHIND[whole] : undefined;
  const at = new THREE.Matrix4(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const walk = (o: THREE.Object3D) => {
    if (wheels.has(o) || o.userData.wingPart || isWingNode(o.name)) return;
    const mesh = o as THREE.Mesh;
    const shell = o.userData.shell as string | undefined;
    // A finished model is all body. One the game built is its three shells: everything else on it is trim.
    if (mesh.isMesh && !o.userData.noShadow && (whole || shell)) {
      const pos = mesh.geometry.getAttribute("position");
      const idx = mesh.geometry.index;
      const n = idx ? idx.count : pos.count;
      at.multiplyMatrices(size, at.multiplyMatrices(home, mesh.matrixWorld));
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const groups = mesh.geometry.groups.length && mats.length > 1 ? mesh.geometry.groups : [{ start: 0, count: n, materialIndex: 0 }];
      for (const g of groups) {
        const mat = mats[g.materialIndex ?? 0];
        // The game's own paint, glass and lamps have taken the model's place by now, but not their names.
        const name = (mesh.userData.surface as string | undefined) ?? mat.name;
        for (let i = g.start; i + 2 < Math.min(n, g.start + g.count); i += 3) {
          for (let c = 0; c < 3; c++) v[c].fromBufferAttribute(pos, idx ? idx.getX(i + c) : i + c).applyMatrix4(at);
          if (necks && name === "carbon" && v.every((p) => isNeck(p, necks))) continue;
          const up = (v[1].z - v[0].z) * (v[2].x - v[0].x) - (v[1].x - v[0].x) * (v[2].z - v[0].z) > 0;
          for (const p of v) tri.push(p.x, p.y, p.z);
          kind.push(
            whole
              ? surfaceKind(name, up || mat.side === THREE.DoubleSide || !!mesh.userData.twoSided)
              : !up ? UNDER : shell === "canopy" ? GLASS : BODY
          );
        }
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(group);
  return new Skin(new Float32Array(tri), new Uint8Array(kind));
}

const isNeck = (p: THREE.Vector3, [x, half, y, z]: readonly [number, number, number, number]) =>
  Math.abs(Math.abs(p.x) - x) < half && p.y > y && p.z < z;

/** The body without the uprights that belonged to the wing just taken off. */
const trimmed = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function withoutNecks(group: THREE.Group, whole: string): void {
  const cut = LEFT_BEHIND[whole];
  if (!cut) return;
  const p = new THREE.Vector3(), at = new THREE.Matrix4();
  group.updateMatrixWorld(true);
  const home = group.matrixWorld.clone().invert();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh.material as THREE.Material).name !== "carbon" || !mesh.geometry.index) return;
    let geo = trimmed.get(mesh.geometry);
    if (!geo) {
      const pos = mesh.geometry.getAttribute("position"), idx = mesh.geometry.index;
      at.multiplyMatrices(home, mesh.matrixWorld);
      const inside = new Uint8Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(at);
        inside[i] = isNeck(p, cut) ? 1 : 0;
      }
      const keep: number[] = [];
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
        if (!(inside[a] && inside[b] && inside[c])) keep.push(a, b, c);
      }
      geo = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(mesh.geometry.attributes)) geo.setAttribute(k, a);
      geo.setIndex(keep);
      trimmed.set(mesh.geometry, geo);
      trimmed.set(geo, geo);
    }
    mesh.geometry = geo;
  });
}

export interface WingWearer {
  /** The part id (wingset.ts). */
  wing?: string;
  /** Forged carbon in place of the twill. */
  wingForged?: boolean;
  /** A finished model's file name, for a car that is one. */
  whole?: string;
}

/**
 * Put the bought wing on this car, in place of its own.
 *
 * Called once the body is there to be measured, and again if the body is
 * changed under it (models.ts swaps the drawn shell for the modelled one).
 * `userData.wing` is what the engine tilts under braking: the new wing's
 * blade if it is the one that moves, and nothing if it is not, because the
 * wing that used to move is gone.
 */
export function wearWing(group: THREE.Group, wearer: WingWearer): void {
  const spec = wearer.wing ? WINGS[wearer.wing] : undefined;
  if (!spec) return;
  void wingFile().then((f) => {
    const model = f?.models.get(spec.model);
    if (!f || !model) {
      group.userData.wingVerdict = "file missing or unreadable";
      return;
    }
    const s = group.scale;
    const swap = (group.userData.shellSwap as Record<string, string> | undefined)?.body ?? "";
    const body = `${wearer.whole ?? group.userData.style}|${s.x.toFixed(4)}|${s.y.toFixed(4)}|${swap}`;
    const key = `${body}|${spec.model}`;
    let entry = fitted.get(key);
    if (entry === undefined) {
      if (read?.body !== body) {
        const skin = skinOf(group, wearer.whole);
        read = { body, skin, seat: findSeat(skin) };
      }
      const fit = fitWing(model, read.skin, read.seat);
      entry = fit && { fit, meshes: join(fit) };
      fitted.set(key, entry);
    }
    if (!entry) {
      group.userData.wingVerdict = "nowhere to stand";
      return;
    }

    // The old one off: the wing in the model, or the parts the kit hung on the tail.
    const gone: THREE.Object3D[] = [];
    group.traverse((o) => {
      if (o.userData.wingPart) gone.push(o);
      else if (isWingNode(o.name) || o.userData.factoryWing) o.visible = false;
    });
    for (const o of gone) o.removeFromParent();
    if (wearer.whole) withoutNecks(group, wearer.whole);

    // The new one on. The car's group may be stretched to its real size; the wing was measured in metres.
    const holder = new THREE.Group();
    holder.name = "shop-wing";
    holder.userData.wingPart = true;
    holder.scale.set(1 / s.x, 1 / s.y, 1 / s.z);
    const blade = new THREE.Group();
    blade.position.set(...entry.fit.pivot);
    let moves = false;
    for (const m of entry.meshes) {
      const lit = m.material === "wing-light" && (group.userData.tailMat as THREE.Material | undefined);
      const cloth = m.material === "wing-carbon" && wearer.wingForged ? "wing-forged" : m.material;
      const mesh = new THREE.Mesh(m.geo, lit || f.materials.get(cloth) || f.materials.get(m.material));
      mesh.castShadow = mesh.receiveShadow = true;
      if (m.moving) moves = true;
      (m.moving ? blade : holder).add(mesh);
    }
    if (moves) holder.add(blade);
    // Where it stands, for whoever checks it (tests/wings.mjs).
    holder.userData.feet = entry.fit.feet;
    holder.userData.place = entry.fit.place;
    group.add(holder);
    group.userData.wing = moves ? blade : undefined;
    group.userData.wingVerdict = `${spec.model} on the ${entry.fit.place}`;
  });
}

/** One mesh to a material, still and moving apart: three or four draws a wing. */
function join(fit: Fit): Array<{ material: string; moving: boolean; geo: THREE.BufferGeometry }> {
  const by = new Map<string, Fit["parts"]>();
  for (const p of fit.parts) {
    const k = `${p.material}|${p.moving}`;
    const list = by.get(k);
    if (list) list.push(p);
    else by.set(k, [p]);
  }
  return [...by.values()].map((list) => {
    const n = list.reduce((a, p) => a + p.position.length / 3, 0);
    const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    const index: number[] = [];
    let o = 0;
    for (const p of list) {
      position.set(p.position, o * 3);
      normal.set(p.normal, o * 3);
      uv.set(p.uv, o * 2);
      for (const i of p.index) index.push(i + o);
      o += p.position.length / 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    return { material: list[0].material, moving: list[0].moving, geo };
  });
}
