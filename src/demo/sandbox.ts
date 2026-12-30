// The sample race's storage: a memory store that stands in for localStorage
// on the demo pages, so the game's own engine can run without ever reaching a
// visitor's real saves.
//
// The game keeps everything a player has in localStorage under keys that
// start with "gulf-road-nights-": the garage, the career, the settings, the
// crew and the runs. The sample race is on the open website, so it must not
// read those keys, change them, or leave anything behind. The engine is the
// game's own and is shared with the full game, so it is not edited to skip
// them. Instead the demo page swaps window.localStorage for a store that lives
// in memory: it is installed before the game loads, it is never backed by the
// browser's localStorage, nothing from the browser is read into it, and a
// reload throws it away. Each race starts from the same seeded garage: the
// sample car, no parts, no rival beaten.
//
// If the browser will not let the swap happen, keepSampleStorageInMemory()
// throws and the race does not start. The sample must never fall back to the
// real storage.

/** The car every visitor drives: free in the showroom, a small hatch. */
export const SAMPLE_CAR_ID = "sharq-hatch";

/** The race length, by its id in src/game/distances.ts: two kilometres. */
export const SAMPLE_DISTANCE_ID = "sprint";

/** The rival's pace, held fixed for the whole race, in km/h. */
export const SAMPLE_RIVAL_KMH = 150;

const GARAGE_KEY = "gulf-road-nights-garage";

class MemoryStorage {
  private items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }
  clear(): void {
    this.items.clear();
  }
  getItem(key: string): string | null {
    return this.items.has(key) ? (this.items.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.items.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }
}

let memory: MemoryStorage | null = null;

/**
 * Replace window.localStorage with the in-memory store. Idempotent. Throws if
 * the browser does not let the replacement take, so a race can never run on
 * the real storage by accident.
 */
export function keepSampleStorageInMemory(): void {
  if (memory) return;
  const store = new MemoryStorage();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get: () => store,
  });
  if (window.localStorage !== (store as unknown as Storage)) {
    throw new Error("The sample race could not take its own storage.");
  }
  memory = store;
}

/**
 * Forget every value and seed the sample garage: the sample car, the default
 * build it is sold with, and the default starting balance. Called before each
 * race, so every race is the same race.
 */
export async function resetSampleStorage(): Promise<void> {
  keepSampleStorageInMemory();
  const store = memory as unknown as MemoryStorage;
  store.clear();
  // Loaded here, after the swap, so nothing in the game's modules is evaluated
  // against the real storage.
  const { freshBuild, STARTING_KD } = await import("@/game/mods");
  const garage = {
    kd: STARTING_KD,
    cars: [SAMPLE_CAR_ID],
    car: SAMPLE_CAR_ID,
    builds: { [SAMPLE_CAR_ID]: freshBuild(SAMPLE_CAR_ID) },
  };
  store.setItem(GARAGE_KEY, JSON.stringify(garage));
}
