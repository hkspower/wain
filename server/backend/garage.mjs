// Garage: cars, parts, equipped slots, fuel, tint and the KD that pays for
// them. Server-authoritative: every price comes from the catalogue parsed
// out of src/game/mods.ts, ownership is checked in the database, and the
// client never sends a balance. See BACKEND.md "Server-authoritative
// purchases" and "Import of an existing browser save".
//
//   register(router, { db, catalogue })
//   getGarage(q, accountId, catalogue)      -> GarageState shape
//   grantCar(q, accountId, carId, catalogue) -> insert a car with its free/factory kit
//   importGarage(q, accountId, save, { catalogue, rivalsBeaten }) -> { clamped }
//
// Money moves go through debit()/credit() below, inside db.tx, with the
// wallet row locked FOR UPDATE and a kd_ledger row per change.

import { auth, limit, httpError, v } from "./http.mjs";
import { FREE_PARTS, FREE_EQUIPPED, STARTER_CAR, slotOf } from "./catalogue.mjs";
import { availability } from "../car-availability.mjs";

/** KD a browser save may bring over. Kept small: the save is client data. */
export const IMPORT_KD_CAP = 5000;
export const IMPORT_CAR_VALUE_CAP = 150000;
const KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;

// ------------------------------------------------------------- wallet

async function lockWallet(q, accountId) {
  const { rows } = await q.query("SELECT kd FROM wallets WHERE account_id = $1 FOR UPDATE", [accountId]);
  if (!rows[0]) throw httpError(404, "not_found", "no wallet");
  return Number(rows[0].kd);
}

async function move(q, accountId, delta, reason, ref) {
  const kd = await lockWallet(q, accountId);
  if (kd + delta < 0) throw httpError(409, "insufficient_kd", "not enough KD", { kd, need: -delta });
  const after = kd + delta;
  await q.query("UPDATE wallets SET kd = $2, updated_at = now() WHERE account_id = $1", [accountId, after]);
  await q.query(
    "INSERT INTO kd_ledger(account_id, delta, balance_after, reason, ref) VALUES ($1, $2, $3, $4, $5)",
    [accountId, delta, after, reason, ref ?? null]
  );
  return after;
}
const debit = (q, id, amount, reason, ref) => move(q, id, -amount, reason, ref);
const credit = (q, id, amount, reason, ref) => move(q, id, amount, reason, ref);

// ------------------------------------------------------------ helpers

function carOr404(cat, id) {
  const c = cat.cars.get(id);
  if (!c) throw httpError(404, "not_found", "unknown car", { field: "car" });
  return c;
}
function partOr404(cat, id) {
  const p = cat.parts.get(id);
  if (!p) throw httpError(404, "not_found", "unknown part", { field: "part" });
  return p;
}
const fuelClamp = (car, x) => Math.max(0, Math.min(car.tankLitres, x));

async function owns(q, accountId, carId) {
  const { rows } = await q.query("SELECT 1 FROM garage_cars WHERE account_id = $1 AND car_id = $2", [accountId, carId]);
  return rows.length > 0;
}
async function mustOwn(q, accountId, carId) {
  if (!(await owns(q, accountId, carId))) throw httpError(409, "conflict", "car not owned", { field: "car" });
}

/** The free launch kit plus the factory build, equipped as freshBuild() does. */
function freshKit(cat, carId) {
  const car = cat.cars.get(carId);
  const parts = FREE_PARTS.map((id) => ({ id, factory: false }));
  const equipped = { ...FREE_EQUIPPED };
  for (const id of car?.factoryBuild ?? []) {
    if (!cat.parts.has(id) || parts.some((p) => p.id === id)) continue;
    parts.push({ id, factory: true });
    const slot = slotOf(cat, id);
    if (slot) equipped[slot] = id;
  }
  return { parts: parts.filter((p) => cat.parts.has(p.id)), equipped };
}

/** Insert a car the account does not own yet, with its free/factory kit. */
export async function grantCar(q, accountId, carId, cat, { fuel = null, tint = 0 } = {}) {
  await q.query("INSERT INTO garage_cars(account_id, car_id, fuel, tint) VALUES ($1, $2, $3, $4)", [
    accountId, carId, fuel, tint,
  ]);
  const kit = freshKit(cat, carId);
  for (const p of kit.parts)
    await q.query(
      "INSERT INTO car_parts(account_id, car_id, part_id, paid_kd, factory) VALUES ($1, $2, $3, 0, $4)",
      [accountId, carId, p.id, p.factory]
    );
  for (const [slot, part] of Object.entries(kit.equipped))
    if (kit.parts.some((p) => p.id === part))
      await q.query(
        "INSERT INTO car_equipped(account_id, car_id, slot, part_id) VALUES ($1, $2, $3, $4)",
        [accountId, carId, slot, part]
      );
}

/** The client's GarageState: { kd, cars, car, builds: { [car]: { owned, equipped, fuel?, tint } } }. */
export async function getGarage(q, accountId) {
  const [w, g, cars, parts, eq] = await Promise.all([
    q.query("SELECT kd FROM wallets WHERE account_id = $1", [accountId]),
    q.query("SELECT current_car FROM garage WHERE account_id = $1", [accountId]),
    q.query("SELECT car_id, fuel, tint FROM garage_cars WHERE account_id = $1 ORDER BY acquired_at, car_id", [accountId]),
    q.query("SELECT car_id, part_id FROM car_parts WHERE account_id = $1 ORDER BY acquired_at, part_id", [accountId]),
    q.query("SELECT car_id, slot, part_id FROM car_equipped WHERE account_id = $1", [accountId]),
  ]);
  const builds = {};
  for (const c of cars.rows) {
    builds[c.car_id] = { owned: [], equipped: {}, tint: Number(c.tint) };
    if (c.fuel !== null && c.fuel !== undefined) builds[c.car_id].fuel = Number(c.fuel);
  }
  for (const p of parts.rows) builds[p.car_id]?.owned.push(p.part_id);
  for (const e of eq.rows) if (builds[e.car_id]) builds[e.car_id].equipped[e.slot] = e.part_id;
  const list = cars.rows.map((c) => c.car_id);
  let car = g.rows[0]?.current_car;
  if (!list.includes(car)) car = list[0] ?? STARTER_CAR;
  return { kd: Number(w.rows[0]?.kd ?? 0), cars: list, car, builds };
}

/**
 * Run `fn` in a transaction, once per (account, Idempotency-Key). A repeat
 * with the same key returns the stored response; the same key for a
 * different purchase is a 409.
 */
async function once(db, req, action, fingerprint, fn) {
  const raw = req.headers["idempotency-key"] ?? req.body?.requestId;
  if (raw !== undefined && (typeof raw !== "string" || !KEY_RE.test(raw)))
    throw httpError(400, "invalid", "Idempotency-Key is invalid", { field: "requestId" });
  const id = req.account.id;
  return db.tx(async (q) => {
    if (raw) {
      // Serialise retries of one key on the wallet row.
      await lockWallet(q, id);
      const { rows } = await q.query(
        "SELECT action, fingerprint, response FROM garage_requests WHERE account_id = $1 AND request_key = $2",
        [id, raw]
      );
      if (rows[0]) {
        if (rows[0].action !== action || rows[0].fingerprint !== fingerprint)
          throw httpError(409, "conflict", "Idempotency-Key reused for a different request");
        const prior = typeof rows[0].response === "string" ? JSON.parse(rows[0].response) : rows[0].response;
        return { ...prior, garage: await getGarage(q, id), replayed: true };
      }
    }
    const out = await fn(q);
    if (raw) {
      const { garage, ...rest } = out;
      await q.query(
        "INSERT INTO garage_requests(account_id, request_key, action, fingerprint, response) VALUES ($1, $2, $3, $4, $5)",
        [id, raw, action, fingerprint, JSON.stringify(rest)]
      );
    }
    return out;
  });
}

// ----------------------------------------------------------- actions

export async function buyCar(q, accountId, carId, cat) {
  const car = carOr404(cat, carId);
  // Switched off in the admin panel: not for sale right now (owned cars are untouched).
  if (availability.isDisabled(carId)) throw httpError(409, "unavailable", "this car is not for sale right now", { field: "car" });
  await lockWallet(q, accountId);
  if (await owns(q, accountId, carId)) throw httpError(409, "conflict", "car already owned", { field: "car" });
  const { rows } = await q.query("SELECT rivals_beaten FROM careers WHERE account_id = $1", [accountId]);
  const rivals = Number(rows[0]?.rivals_beaten ?? 0);
  if (rivals < car.lockedRivals) throw httpError(409, "locked", "beat more rivals first", { rivals: car.lockedRivals });
  if (car.lockedCar && !(await owns(q, accountId, car.lockedCar)))
    throw httpError(409, "locked", "own the required car first", { car: car.lockedCar });
  if (car.price > 0) await debit(q, accountId, car.price, "buy_car", carId);
  await grantCar(q, accountId, carId, cat);
}

export async function buyPart(q, accountId, carId, partId, cat) {
  carOr404(cat, carId);
  const part = partOr404(cat, partId);
  await lockWallet(q, accountId);
  await mustOwn(q, accountId, carId);
  const have = await q.query(
    "SELECT 1 FROM car_parts WHERE account_id = $1 AND car_id = $2 AND part_id = $3",
    [accountId, carId, partId]
  );
  if (have.rows.length) throw httpError(409, "conflict", "part already owned", { field: "part" });
  if (part.price > 0) await debit(q, accountId, part.price, "buy_part", `${carId}/${partId}`);
  await q.query(
    "INSERT INTO car_parts(account_id, car_id, part_id, paid_kd, factory) VALUES ($1, $2, $3, $4, false)",
    [accountId, carId, partId, part.price]
  );
  const slot = slotOf(cat, partId);
  if (slot)
    await q.query(
      `INSERT INTO car_equipped(account_id, car_id, slot, part_id) VALUES ($1, $2, $3, $4)
       ON CONFLICT (account_id, car_id, slot) DO NOTHING`,
      [accountId, carId, slot, partId]
    );
}

export async function equip(q, accountId, carId, partId, cat) {
  carOr404(cat, carId);
  partOr404(cat, partId);
  const slot = slotOf(cat, partId);
  if (!slot) throw httpError(409, "conflict", "part is not equippable", { field: "part" });
  const have = await q.query(
    "SELECT 1 FROM car_parts WHERE account_id = $1 AND car_id = $2 AND part_id = $3",
    [accountId, carId, partId]
  );
  if (!have.rows.length) throw httpError(409, "conflict", "part not owned on that car", { field: "part" });
  await q.query(
    `INSERT INTO car_equipped(account_id, car_id, slot, part_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (account_id, car_id, slot) DO UPDATE SET part_id = EXCLUDED.part_id`,
    [accountId, carId, slot, partId]
  );
}

/** Empty a slot. Slots with a free default (paint, glow, intake, diff) fall back to it. */
export async function unequip(q, accountId, carId, slot, cat) {
  carOr404(cat, carId);
  if (!cat.exclusive.has(slot)) throw httpError(400, "invalid", "slot is invalid", { field: "slot" });
  await mustOwn(q, accountId, carId);
  const def = FREE_EQUIPPED[slot];
  if (def) {
    const has = await q.query(
      "SELECT 1 FROM car_parts WHERE account_id = $1 AND car_id = $2 AND part_id = $3",
      [accountId, carId, def]
    );
    if (!has.rows.length)
      await q.query("INSERT INTO car_parts(account_id, car_id, part_id, paid_kd) VALUES ($1, $2, $3, 0)", [accountId, carId, def]);
    await q.query(
      `INSERT INTO car_equipped(account_id, car_id, slot, part_id) VALUES ($1, $2, $3, $4)
       ON CONFLICT (account_id, car_id, slot) DO UPDATE SET part_id = EXCLUDED.part_id`,
      [accountId, carId, slot, def]
    );
  } else {
    await q.query("DELETE FROM car_equipped WHERE account_id = $1 AND car_id = $2 AND slot = $3", [accountId, carId, slot]);
  }
}

/** What the dealer pays: car * RESALE_CAR_FRAC + paid parts * RESALE_PART_FRAC (factory/free/imported = 0). */
export async function tradeIn(q, accountId, carId, cat) {
  const car = carOr404(cat, carId);
  const { rows } = await q.query(
    "SELECT paid_kd FROM car_parts WHERE account_id = $1 AND car_id = $2 AND NOT factory",
    [accountId, carId]
  );
  let paid = Math.round(car.price * cat.resaleCarFrac);
  for (const r of rows) paid += Math.round(Number(r.paid_kd) * cat.resalePartFrac);
  return paid;
}

export async function sellCar(q, accountId, carId, cat) {
  carOr404(cat, carId);
  await lockWallet(q, accountId);
  await mustOwn(q, accountId, carId);
  const n = await q.query("SELECT count(*)::int AS n FROM garage_cars WHERE account_id = $1", [accountId]);
  if (Number(n.rows[0].n) <= 1) throw httpError(409, "conflict", "cannot sell your last car");
  // Imported cars (and their parts) came from a client-held save, not from
  // KD spent here: selling one returns nothing.
  const imp = await q.query("SELECT imported FROM garage_cars WHERE account_id = $1 AND car_id = $2", [accountId, carId]);
  const paid = imp.rows[0]?.imported ? 0 : await tradeIn(q, accountId, carId, cat);
  await q.query("DELETE FROM garage_cars WHERE account_id = $1 AND car_id = $2", [accountId, carId]);
  if (paid > 0) await credit(q, accountId, paid, "sell_car", carId);
  const cur = await q.query("SELECT current_car FROM garage WHERE account_id = $1", [accountId]);
  if (cur.rows[0]?.current_car === carId) {
    const first = await q.query(
      "SELECT car_id FROM garage_cars WHERE account_id = $1 ORDER BY acquired_at, car_id LIMIT 1",
      [accountId]
    );
    await q.query("UPDATE garage SET current_car = $2, updated_at = now() WHERE account_id = $1", [accountId, first.rows[0].car_id]);
  }
  return paid;
}

// ------------------------------------------------------------- import

/**
 * Import the garage half of a browser save (`gulf-road-nights-garage`)
 * with the trust rules in BACKEND.md. Call inside the import transaction
 * (import-save.mjs owns the once-per-account check and imported_save_at).
 * Refuses with 409 if the account has already bought, sold or imported.
 * Replaces the account's garage with the clamped save.
 */
export async function importGarage(q, accountId, save, { catalogue: cat, rivalsBeaten = 0 } = {}) {
  const clamped = [];
  const g = save && typeof save === "object" && !Array.isArray(save) ? save : {};
  const prior = await q.query(
    "SELECT 1 FROM kd_ledger WHERE account_id = $1 AND reason IN ('buy_car','buy_part','sell_car','import') LIMIT 1",
    [accountId]
  );
  if (prior.rows.length) throw httpError(409, "conflict", "garage already has purchases or an import");
  const current = await lockWallet(q, accountId);

  // KD.
  let kd = typeof g.kd === "number" && Number.isFinite(g.kd) ? Math.max(0, Math.floor(g.kd)) : 0;
  if (kd > IMPORT_KD_CAP) {
    clamped.push({ field: "kd", from: kd, to: IMPORT_KD_CAP });
    kd = IMPORT_KD_CAP;
  }
  if (kd > current) {
    const after = kd;
    await q.query("UPDATE wallets SET kd = $2, updated_at = now() WHERE account_id = $1", [accountId, after]);
    await q.query(
      "INSERT INTO kd_ledger(account_id, delta, balance_after, reason, ref) VALUES ($1, $2, $3, 'import', 'garage')",
      [accountId, after - current, after]
    );
  }

  // Builds: accept the legacy top-level owned/equipped shape too (loadGarage does).
  const rawCars = Array.isArray(g.cars) ? g.cars.filter((x) => typeof x === "string").slice(0, 200) : [];
  const builds = g.builds && typeof g.builds === "object" && !Array.isArray(g.builds) ? { ...g.builds } : {};
  if (Array.isArray(g.owned)) {
    const who = typeof g.car === "string" ? g.car : rawCars[0] ?? STARTER_CAR;
    builds[who] = { owned: g.owned, equipped: g.equipped ?? {} };
  }

  // Cars: known, unlocked, cheapest first within the sticker-value cap; starter always.
  const rivals = Math.max(0, Math.floor(Number(rivalsBeaten) || 0));
  const want = [...new Set([STARTER_CAR, ...rawCars])];
  const known = [];
  for (const id of want) {
    const c = cat.cars.get(id);
    if (!c) { clamped.push({ field: "cars", dropped: String(id).slice(0, 64), why: "unknown" }); continue; }
    if (c.lockedRivals > rivals) { clamped.push({ field: "cars", dropped: id, why: "locked" }); continue; }
    known.push(c);
  }
  known.sort((a, b) => (a.id === STARTER_CAR ? -1 : b.id === STARTER_CAR ? 1 : a.price - b.price));
  const keep = [];
  let total = 0;
  for (const c of known) {
    if (c.id !== STARTER_CAR && total + c.price > IMPORT_CAR_VALUE_CAP) {
      clamped.push({ field: "cars", dropped: c.id, why: "value_cap" });
      continue;
    }
    if (c.id !== STARTER_CAR) total += c.price;
    keep.push(c);
  }
  // lockedCar prerequisites must also survive.
  const kept = new Set(keep.map((c) => c.id));
  for (const c of [...keep]) if (c.lockedCar && !kept.has(c.lockedCar)) {
    kept.delete(c.id);
    clamped.push({ field: "cars", dropped: c.id, why: "locked" });
  }

  await q.query("DELETE FROM garage_cars WHERE account_id = $1", [accountId]);
  for (const id of kept) {
    const car = cat.cars.get(id);
    const b = builds[id] && typeof builds[id] === "object" ? builds[id] : {};
    let fuel = null;
    if (typeof b.fuel === "number" && Number.isFinite(b.fuel)) {
      fuel = Math.max(car.tankLitres * 0.1, Math.min(car.tankLitres, b.fuel));
      if (fuel !== b.fuel) clamped.push({ field: `builds.${id}.fuel`, from: b.fuel, to: fuel });
    }
    const tint = typeof b.tint === "number" && Number.isFinite(b.tint) ? Math.max(0, Math.min(100, Math.round(b.tint))) : 0;
    await grantCar(q, accountId, id, cat, { fuel, tint });
    if (id !== STARTER_CAR)
      await q.query("UPDATE garage_cars SET imported = true WHERE account_id = $1 AND car_id = $2", [accountId, id]);
    const owned = new Set(freshKit(cat, id).parts.map((p) => p.id));
    for (const pid of Array.isArray(b.owned) ? b.owned.slice(0, 500) : []) {
      if (typeof pid !== "string" || owned.has(pid)) continue;
      if (!cat.parts.has(pid)) { clamped.push({ field: `builds.${id}.owned`, dropped: pid.slice(0, 64), why: "unknown" }); continue; }
      owned.add(pid);
      await q.query("INSERT INTO car_parts(account_id, car_id, part_id, paid_kd) VALUES ($1, $2, $3, 0)", [accountId, id, pid]);
    }
    const eq = b.equipped && typeof b.equipped === "object" ? b.equipped : {};
    for (const [slot, pid] of Object.entries(eq)) {
      if (typeof pid !== "string" || !owned.has(pid) || slotOf(cat, pid) !== slot) {
        clamped.push({ field: `builds.${id}.equipped.${String(slot).slice(0, 32)}`, why: "invalid" });
        continue;
      }
      await q.query(
        `INSERT INTO car_equipped(account_id, car_id, slot, part_id) VALUES ($1, $2, $3, $4)
         ON CONFLICT (account_id, car_id, slot) DO UPDATE SET part_id = EXCLUDED.part_id`,
        [accountId, id, slot, pid]
      );
    }
  }
  const car = typeof g.car === "string" && kept.has(g.car) ? g.car : STARTER_CAR;
  await q.query(
    `INSERT INTO garage(account_id, current_car) VALUES ($1, $2)
     ON CONFLICT (account_id) DO UPDATE SET current_car = EXCLUDED.current_car, updated_at = now()`,
    [accountId, car]
  );
  return { clamped };
}

// -------------------------------------------------------------- routes

export function register(router, ctx) {
  const { db, catalogue: cat } = ctx;
  const authed = auth(db);
  const buyLimit = limit("garage-write", 60, 60_000);
  const carId = (b) => v.str(b, "car", { max: 64, re: v.id });
  const partId = (b) => v.str(b, "part", { max: 64, re: v.id });

  router.get("/v1/garage", authed, (req) => getGarage(db, req.account.id));
  router.get("/v1/garage/kd", authed, async (req) => ({ kd: (await getGarage(db, req.account.id)).kd }));

  router.post("/v1/garage/buy-car", authed, buyLimit, async (req) => {
    const car = carId(req.body);
    return once(db, req, "buy-car", car, async (q) => {
      await buyCar(q, req.account.id, car, cat);
      return { garage: await getGarage(q, req.account.id) };
    });
  });

  router.post("/v1/garage/buy-part", authed, buyLimit, async (req) => {
    const car = carId(req.body);
    const part = partId(req.body);
    return once(db, req, "buy-part", `${car}/${part}`, async (q) => {
      await buyPart(q, req.account.id, car, part, cat);
      return { garage: await getGarage(q, req.account.id) };
    });
  });

  router.post("/v1/garage/sell-car", authed, buyLimit, async (req) => {
    const car = carId(req.body);
    return once(db, req, "sell-car", car, async (q) => {
      const paid = await sellCar(q, req.account.id, car, cat);
      return { garage: await getGarage(q, req.account.id), paid };
    });
  });

  router.post("/v1/garage/equip", authed, buyLimit, async (req) => {
    const car = carId(req.body);
    const part = partId(req.body);
    return db.tx(async (q) => {
      await equip(q, req.account.id, car, part, cat);
      return { garage: await getGarage(q, req.account.id) };
    });
  });

  router.post("/v1/garage/unequip", authed, buyLimit, async (req) => {
    const car = carId(req.body);
    const slot = v.str(req.body, "slot", { max: 32, re: /^[a-z]{1,32}$/ });
    return db.tx(async (q) => {
      await unequip(q, req.account.id, car, slot, cat);
      return { garage: await getGarage(q, req.account.id) };
    });
  });

  router.post("/v1/garage/select", authed, buyLimit, async (req) => {
    const car = carId(req.body);
    return db.tx(async (q) => {
      await mustOwn(q, req.account.id, car);
      await q.query(
        `INSERT INTO garage(account_id, current_car) VALUES ($1, $2)
         ON CONFLICT (account_id) DO UPDATE SET current_car = EXCLUDED.current_car, updated_at = now()`,
        [req.account.id, car]
      );
      return { garage: await getGarage(q, req.account.id) };
    });
  });

  router.put("/v1/garage/cars/:car", authed, buyLimit, async (req) => {
    const car = v.str(req.params, "car", { max: 64, re: v.id });
    const c = carOr404(cat, car);
    const fuel = v.num(req.body, "fuel", { min: 0, max: 10000, optional: true });
    const tint = v.num(req.body, "tint", { min: 0, max: 100, optional: true });
    return db.tx(async (q) => {
      await mustOwn(q, req.account.id, car);
      if (fuel !== undefined)
        await q.query("UPDATE garage_cars SET fuel = $3 WHERE account_id = $1 AND car_id = $2", [req.account.id, car, fuelClamp(c, fuel)]);
      if (tint !== undefined)
        await q.query("UPDATE garage_cars SET tint = $3 WHERE account_id = $1 AND car_id = $2", [req.account.id, car, Math.round(tint)]);
      return { garage: await getGarage(q, req.account.id) };
    });
  });
}
