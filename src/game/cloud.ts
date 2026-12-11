// The player's profile in the data center.
//
// The backend (server/backend, BACKEND.md) keeps accounts, the garage and its
// KD, the career, race history and settings in Postgres, and it is the truth
// for money: it checks every purchase and computes every payout. This module
// is the browser's half of it, written so the game behaves exactly as it
// always did when there is no server:
//
//   - NEXT_PUBLIC_API_BASE unset  -> everything here is a no-op.
//   - server unreachable          -> the browser save keeps working, the
//                                    queue retries, and the status says
//                                    "offline, saved on this device".
//   - server reachable            -> the server's garage, KD, career and
//                                    settings win; the game's local saves
//                                    are overwritten with them after every
//                                    batch of writes, so local can never get
//                                    ahead of the server.
//
// The game's own code is untouched at its call sites: every save goes
// through writeJSON (storage.ts), which tells this module the key and the
// value, and this module works out what changed (a car bought, a part fitted)
// and sends the matching server call. A call the server refuses (not enough
// KD, a lock) simply leaves the server's state, and the next reconcile puts
// the local save back in line.
//
// What leaves the browser: the garage, career stats, race results, settings
// and the display name, under a random guest token. No email is involved
// unless one is linked later.

import { onWrite } from "./storage";

const BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/+$/, "");

const TOKEN_KEY = "gulf-road-nights-account";
const STATE_KEY = "gulf-road-nights-cloud";
const GARAGE_KEY = "gulf-road-nights-garage";
const CAREER_KEY = "gulf-road-nights-career";
const SETTINGS_KEY = "gulf-road-nights-settings";
const PROGRESS_KEY = "gulf-road-nights-progress";
const PROFILE_KEY = "gulf-road-nights-profile";
const RUNS_KEY = "gulf-road-nights-runs";

export type CloudStatus = "off" | "connecting" | "online" | "offline";
export interface CloudState {
  status: CloudStatus;
  /** The short public id of this account, for support. */
  publicId: string | null;
  lastSync: number | null;
  /** Set when the server overrode something the player did. */
  note: string | null;
  /** Cars the shop has switched off (the admin panel's Cars list): not for sale right now. */
  unavailable: string[];
  /** The signed-in account, once /v1/me has answered. `linked` = an email is attached. */
  account: CloudAccount | null;
}
export interface CloudAccount { id: string; name: string; email?: string; linked: boolean }
/** What the server render and the first client render see: no cloud, nothing off. */
export const CLOUD_SERVER_STATE: CloudState = { status: "off", publicId: null, lastSync: null, note: null, unavailable: [], account: null };

interface GarageBuild { owned: string[]; equipped: Record<string, string>; fuel?: number; tint?: number }
interface GarageShape { kd: number; cars: string[]; car: string; builds: Record<string, GarageBuild> }
interface Saved { imported?: boolean; publicId?: string; lastSync?: number }

let state: CloudState = { ...CLOUD_SERVER_STATE, status: BASE ? "connecting" : "off" };
const subs = new Set<() => void>();
const set = (patch: Partial<CloudState>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};
export const cloudEnabled = (): boolean => !!BASE;
export const getCloudState = (): CloudState => state;
export function subscribeCloud(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

const has = typeof window !== "undefined";
const readJSON = <T>(k: string): T | null => {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const saved = (): Saved => readJSON<Saved>(STATE_KEY) ?? {};
const saveState = (s: Saved) => {
  try { localStorage.setItem(STATE_KEY, JSON.stringify({ ...saved(), ...s })); } catch {}
};

interface Reply<T = Record<string, unknown>> { ok: boolean; status: number; body: T; network: boolean }

async function call<T = Record<string, unknown>>(method: string, path: string, body?: unknown, auth = true): Promise<Reply<T>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (auth) {
      const t = localStorage.getItem(TOKEN_KEY);
      if (t) headers.authorization = `Bearer ${t}`;
    }
    const res = await fetch(`${BASE}/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal });
    let parsed: unknown = {};
    try { parsed = await res.json(); } catch {}
    return { ok: res.ok, status: res.status, body: parsed as T, network: false };
  } catch {
    return { ok: false, status: 0, body: {} as T, network: true };
  } finally {
    clearTimeout(timer);
  }
}

// ---- one queue: calls run one at a time, in the order they were made ----
let chain: Promise<unknown> = Promise.resolve();
const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
  const next = chain.then(job, job);
  chain = next.catch(() => undefined);
  return next;
};

let serverGarage: GarageShape | null = null;
let suppress = false; // our own writes to the local save must not be pushed back

function writeLocal(key: string, value: unknown) {
  suppress = true;
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  suppress = false;
}
/** `structural`: the cars, parts or the selected car changed, so the engine must rebuild the car. */
function announce(structural = false) {
  try { window.dispatchEvent(new CustomEvent("grn:cloud-synced", { detail: { structural } })); } catch {}
}
const shape = (g: GarageShape | null) =>
  JSON.stringify(g && { car: g.car, cars: g.cars, builds: Object.fromEntries(Object.entries(g.builds ?? {}).map(([id, b]) => [id, [b.owned, b.equipped]])) });

async function ensureAccount(): Promise<boolean> {
  if (localStorage.getItem(TOKEN_KEY)) return true;
  const prof = readJSON<{ name?: string }>(PROFILE_KEY);
  const name = (prof?.name ?? "").trim().slice(0, 24);
  const r = await call<{ token?: string; account?: { id?: string } }>("POST", "/auth/guest", name ? { name } : {}, false);
  if (!r.ok || !r.body.token) return false;
  try { localStorage.setItem(TOKEN_KEY, r.body.token); } catch { return false; }
  saveState({ publicId: r.body.account?.id });
  return true;
}

/** The browser's existing save, sent once so nobody starts over. */
async function importExisting(): Promise<void> {
  const s = saved();
  if (s.imported) return;
  const garage = localStorage.getItem(GARAGE_KEY);
  if (garage) {
    const body = {
      garage,
      career: localStorage.getItem(CAREER_KEY) ?? undefined,
      settings: localStorage.getItem(SETTINGS_KEY) ?? undefined,
      rivalsBeaten: localStorage.getItem(PROGRESS_KEY) ?? undefined,
      quests: localStorage.getItem(RUNS_KEY) ?? undefined,
    };
    const r = await call("POST", "/import/save", body);
    if (r.network) throw new Error("offline");
    // 409 = already imported, or the account is past the import window:
    // either way the server's copy is what counts from here.
  }
  saveState({ imported: true });
}

/** Which cars the shop has switched off. Public, so it works before the account does. */
async function loadAvailability(): Promise<void> {
  const r = await call<{ disabled?: unknown }>("GET", "/cars/availability", undefined, false);
  if (!r.ok || !Array.isArray(r.body.disabled)) return;
  const list = (r.body.disabled as unknown[]).filter((x): x is string => typeof x === "string").sort();
  if (JSON.stringify(list) !== JSON.stringify(state.unavailable)) set({ unavailable: list });
}

/** Pull everything and make it the local save. Server wins. */
async function pull(): Promise<boolean> {
  void loadAvailability();
  const [g, c, st, me] = await Promise.all([
    call<GarageShape>("GET", "/garage"),
    call<{ profile?: Record<string, number>; rivalsBeaten?: number }>("GET", "/career"),
    call<{ settings?: Record<string, unknown> }>("GET", "/settings"),
    call<{ account?: CloudAccount }>("GET", "/me"),
  ]);
  if (g.network || c.network) return false;
  if (g.status === 401) {
    // The token was revoked or the account deleted: start a new guest next time.
    try { localStorage.removeItem(TOKEN_KEY); } catch {}
    saveState({ imported: false, publicId: undefined });
    return false;
  }
  if (!g.ok) return false;
  serverGarage = g.body;
  reconcileGarage(g.body);
  if (c.ok && c.body.profile) {
    writeLocal(CAREER_KEY, c.body.profile);
    if (typeof c.body.rivalsBeaten === "number") {
      try { suppress = true; localStorage.setItem(PROGRESS_KEY, String(c.body.rivalsBeaten)); } finally { suppress = false; }
    }
  }
  if (st.ok && st.body.settings) writeLocal(SETTINGS_KEY, { ...(readJSON<object>(SETTINGS_KEY) ?? {}), ...st.body.settings });
  if (me.ok && me.body.account?.id) saveState({ publicId: me.body.account.id });
  saveState({ lastSync: Date.now() });
  set({ status: "online", publicId: me.body.account?.id ?? saved().publicId ?? null, lastSync: Date.now(), account: me.ok ? me.body.account ?? null : state.account });
  announce();
  return true;
}

/** Local garage := the server's, keeping the live fuel and tint the player has now. */
function reconcileGarage(srv: GarageShape) {
  const local = readJSON<GarageShape>(GARAGE_KEY);
  const next: GarageShape = JSON.parse(JSON.stringify(srv));
  if (local?.builds) {
    for (const [id, b] of Object.entries(next.builds ?? {})) {
      const lb = local.builds[id];
      if (lb && typeof lb.fuel === "number") b.fuel = lb.fuel;
      if (lb && typeof lb.tint === "number") b.tint = lb.tint;
    }
  }
  const changed = JSON.stringify(local) !== JSON.stringify(next);
  writeLocal(GARAGE_KEY, next);
  if (changed) announce(shape(local) !== shape(next));
}

type Op = { m: string; p: string; b?: unknown };

/** What the player did to the garage since the server's copy: the calls that say so. */
function diffGarage(from: GarageShape, to: GarageShape): Op[] {
  const ops: Op[] = [];
  for (const id of from.cars) if (!to.cars.includes(id)) ops.push({ m: "POST", p: "/garage/sell-car", b: { car: id } });
  for (const id of to.cars) if (!from.cars.includes(id)) ops.push({ m: "POST", p: "/garage/buy-car", b: { car: id } });
  for (const id of to.cars) {
    const a = from.builds?.[id] ?? { owned: [], equipped: {} };
    const b = to.builds?.[id] ?? { owned: [], equipped: {} };
    const known = new Set(from.cars.includes(id) ? a.owned : []);
    // A car bought just now arrives with its free and factory parts; only
    // parts beyond them cost anything, and the server tells us when we are wrong.
    if (from.cars.includes(id)) for (const p of b.owned) if (!known.has(p)) ops.push({ m: "POST", p: "/garage/buy-part", b: { car: id, part: p } });
    for (const [slot, part] of Object.entries(b.equipped ?? {})) if (a.equipped?.[slot] !== part) ops.push({ m: "POST", p: "/garage/equip", b: { car: id, part } });
    for (const slot of Object.keys(a.equipped ?? {})) if (!(slot in (b.equipped ?? {}))) ops.push({ m: "POST", p: "/garage/unequip", b: { car: id, slot } });
  }
  if (to.car && to.car !== from.car) ops.push({ m: "POST", p: "/garage/select", b: { car: to.car } });
  return ops;
}

let flushTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleFlush(ms = 700) {
  if (!BASE) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => { flushTimer = null; void enqueue(flushGarage); }, ms);
}

async function flushGarage(): Promise<void> {
  if (!serverGarage) return;
  const local = readJSON<GarageShape>(GARAGE_KEY);
  if (!local) return;
  let from = serverGarage;
  // One call at a time, and the diff is recomputed against the server's
  // reply each time: a bought car arrives with its free and factory parts
  // already fitted, so those need no calls of their own.
  for (let guard = 0; guard < 80; guard++) {
    const op = diffGarage(from, local)[0];
    if (!op) break;
    const r = await call<{ garage?: GarageShape }>(op.m, op.p, op.b);
    if (r.network) { set({ status: "offline" }); return; }
    if (!r.ok || !r.body.garage) {
      // Refused (not enough KD, locked, not owned): take the server's word.
      set({ note: `The server did not accept a change (${op.p.split("/").pop()}); your account was restored.` });
      break;
    }
    from = r.body.garage;
  }
  const g = await call<GarageShape>("GET", "/garage");
  if (g.ok) {
    serverGarage = g.body;
    reconcileGarage(g.body);
    set({ status: "online", lastSync: Date.now() });
  } else if (g.network) set({ status: "offline" });
}

let settingsTimer: ReturnType<typeof setTimeout> | null = null;
let nameTimer: ReturnType<typeof setTimeout> | null = null;

onWrite((key, value) => {
  if (!BASE || suppress || !has) return;
  if (key === GARAGE_KEY) scheduleFlush();
  else if (key === SETTINGS_KEY) {
    if (settingsTimer) clearTimeout(settingsTimer);
    settingsTimer = setTimeout(() => void enqueue(async () => { await call("PUT", "/settings", value); }), 1500);
  } else if (key === PROFILE_KEY) {
    const name = String((value as { name?: string })?.name ?? "").trim().slice(0, 24);
    if (!name) return;
    if (nameTimer) clearTimeout(nameTimer);
    nameTimer = setTimeout(() => void enqueue(async () => { await call("PATCH", "/me", { name }); }), 1500);
  }
});

export interface RaceReport {
  clientRaceId: string;
  rival: string;
  won: boolean;
  car: string;
  timeMs?: number;
  topSpeed?: number;
  wager?: number;
  clean?: boolean;
  bestLapMs?: number;
}

/** A finished rival race: the server computes the payout, then the save follows it. */
export function reportRace(r: RaceReport): void {
  if (!BASE || !has) return;
  void enqueue(async () => {
    if (!serverGarage) return;
    // Local changes (a purchase made a moment ago) go first so the car is owned.
    await flushGarage();
    const body = {
      clientRaceId: r.clientRaceId, mode: "rival", track: "gulf-road", car: r.car, won: r.won, rival: r.rival,
      timeMs: r.timeMs && r.timeMs > 0 ? Math.round(r.timeMs) : undefined,
      topSpeed: r.topSpeed, wager: r.wager ?? 0, clean: r.clean ?? false,
      bestLapMs: r.bestLapMs && r.bestLapMs > 0 ? Math.round(r.bestLapMs) : undefined,
    };
    const res = await call("POST", "/races", body);
    if (res.network) { set({ status: "offline" }); return; }
    // A result the server cannot take (an invalid field) must not wipe the
    // win the player just earned: leave the local save as it is.
    if (!res.ok) { set({ note: "A race result could not be recorded on your account." }); return; }
    await pull();
  });
}

let started = false;
/** Start syncing: a guest account, the one-time import, then the server's save. Safe to call again. */
export function startCloud(): void {
  if (!BASE || !has || started) return;
  started = true;
  const attempt = async (delay: number) => {
    try {
      set({ status: "connecting" });
      if (!(await ensureAccount())) throw new Error("offline");
      await importExisting();
      if (!(await pull())) throw new Error("offline");
    } catch {
      set({ status: "offline", publicId: saved().publicId ?? null });
      setTimeout(() => void enqueue(() => attempt(Math.min(delay * 2, 120_000))), delay);
    }
  };
  void enqueue(() => attempt(5_000));
  // An operator can switch a car on or off at any time.
  setInterval(() => void loadAvailability(), 5 * 60_000);
  window.addEventListener("online", () => void enqueue(async () => { if (state.status !== "online") { started = false; startCloud(); } }));
}

// ---- signing in: link an email to this guest, or sign in on a new device ----

/** Why a sign-in step did not work, as a code the panel turns into words. */
export type AuthError = "invalid" | "invalid_code" | "rate_limited" | "conflict" | "email_disabled" | "offline" | "banned" | "other";
export type AuthResult = { ok: true } | { ok: false; error: AuthError; retryAfter?: number };

async function authStep(method: string, path: string, body: unknown, auth: boolean): Promise<{ result: AuthResult; data: Record<string, unknown> }> {
  const r = await call<Record<string, unknown> & { error?: string; retryAfter?: number }>(method, path, body, auth);
  if (r.network) return { result: { ok: false, error: "offline" }, data: {} };
  if (r.ok) return { result: { ok: true }, data: r.body };
  const code = String(r.body.error ?? "");
  const known: AuthError[] = ["invalid", "invalid_code", "rate_limited", "conflict", "email_disabled", "banned"];
  const error = (known as string[]).includes(code) ? (code as AuthError) : "other";
  return { result: { ok: false, error, retryAfter: typeof r.body.retryAfter === "number" ? r.body.retryAfter : undefined }, data: r.body };
}

/** Guest -> account: send a 6-digit code to this email. */
export async function startLink(email: string): Promise<AuthResult> {
  if (!BASE || !has) return { ok: false, error: "offline" };
  return (await authStep("POST", "/auth/email/start", { email }, true)).result;
}

/** Guest -> account: check the code; on success this account has the email. */
export async function verifyLink(email: string, code: string): Promise<AuthResult> {
  if (!BASE || !has) return { ok: false, error: "offline" };
  const { result, data } = await authStep("POST", "/auth/email/verify", { email, code }, true);
  if (result.ok && data.account) set({ account: data.account as CloudAccount });
  return result;
}

/** New device: send a sign-in code to the email of an existing account. */
export async function startLogin(email: string): Promise<AuthResult> {
  if (!BASE || !has) return { ok: false, error: "offline" };
  return (await authStep("POST", "/auth/login/start", { email }, false)).result;
}

/** New device: check the code, take that account's token, and let its save replace this one. */
export async function verifyLogin(email: string, code: string): Promise<AuthResult> {
  if (!BASE || !has) return { ok: false, error: "offline" };
  const { result, data } = await authStep("POST", "/auth/login/verify", { email, code }, false);
  if (!result.ok) return result;
  if (typeof data.token !== "string") return { ok: false, error: "other" };
  try { localStorage.setItem(TOKEN_KEY, data.token); } catch { return { ok: false, error: "other" }; }
  // The account's own save is the truth now: no import of this browser's save.
  saveState({ imported: true, publicId: (data.account as CloudAccount | undefined)?.id });
  serverGarage = null;
  set({ account: (data.account as CloudAccount | undefined) ?? null, status: "connecting", note: null });
  await enqueue(async () => { if (!(await pull())) set({ status: "offline" }); });
  return result;
}

/** Leave this device: revoke its token. The save stays here and becomes a fresh guest's. */
export async function signOut(): Promise<void> {
  if (!BASE || !has) return;
  await call("POST", "/auth/logout");
  try { localStorage.removeItem(TOKEN_KEY); } catch {}
  saveState({ imported: false, publicId: undefined, lastSync: undefined });
  serverGarage = null;
  set({ account: null, publicId: null, lastSync: null, status: "connecting", note: null });
  started = false;
  startCloud();
}

/** Sync now (the settings panel's button). */
export function syncNow(): void {
  if (!BASE || !has) return;
  void enqueue(async () => {
    if (!serverGarage) { started = false; startCloud(); return; }
    await flushGarage();
    await pull();
  });
}
