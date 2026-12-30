/**
 * «مكالماتك الأخيرة»: the last five calls made on this device, for her call
 * centre (23 December, on request). A phone keeps its recent calls, and asking
 * the same thing again is what most of them are for.
 *
 * Who was called, when, and what was asked. In this browser's localStorage and
 * nowhere else, and /privacy says so. Written by the call itself (WainAiCall)
 * as a line goes down; read and cleared by ShouqCenter.
 *
 * What is stored is a stranger's to edit and an older build's to have written,
 * so a value that does not parse is no calls, never a crash, and a browser that
 * keeps nothing (private mode, storage blocked) simply has no list.
 */
import type { CallPersona } from "@/lib/wain-ai";
import { kuwaitDay } from "@/lib/kuwait-time";
import { toArabicDigits } from "@/lib/place-kit";
import { addDays, weekday, WEEKDAY_AR } from "@/lib/plan-date";

export interface LoggedCall {
  who: CallPersona;
  /** When the call ended, ms since the epoch. */
  at: number;
  /** The last thing asked on it, or null for a call nothing was asked on. */
  q: string | null;
}

export const CALLS_KEY = "wain:calls:v1";
export const MAX_CALLS = 5;
/** The most a question handed to سالم carries (salemHandoff). */
const MAX_ASKED = 120;
/** The list on screen hears of a call that ended in the sheet over it: the
 *  browser's own `storage` event only reaches the other tabs. */
const CHANGED = "wain:calls";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function local(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Safari with storage blocked throws on the read of the property itself.
    return null;
  }
}

function changed(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
}

/** The calls, newest first. One that is not a call, or that has not happened
 *  yet (a clock put right since), is left out. */
export function readCalls(store: Store | null = local(), now = Date.now()): LoggedCall[] {
  try {
    const raw: unknown = JSON.parse(store?.getItem(CALLS_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .flatMap((c: Partial<LoggedCall> | null): LoggedCall[] => {
        if (!c || (c.who !== "shouq" && c.who !== "salem")) return [];
        if (typeof c.at !== "number" || !Number.isFinite(c.at) || c.at > now + 60_000) return [];
        return [{ who: c.who, at: c.at, q: (typeof c.q === "string" && c.q.trim().slice(0, MAX_ASKED)) || null }];
      })
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_CALLS);
  } catch {
    return [];
  }
}

/** A call is over. The same thing asked of the same one twice running is one
 *  line with the later time, as a phone groups them: five questions fill the
 *  list, not the same question five times. */
export function logCall(who: CallPersona, asked: string | null, store: Store | null = local(), now = Date.now()): void {
  const q = asked?.trim().slice(0, MAX_ASKED) || null;
  const before = readCalls(store, now);
  const last = before[0];
  const rest = last && last.who === who && last.q === q ? before.slice(1) : before;
  try {
    store?.setItem(CALLS_KEY, JSON.stringify([{ who, at: now, q }, ...rest].slice(0, MAX_CALLS)));
  } catch {
    /* full or blocked: this call is not kept */
  }
  changed();
}

export function clearCalls(store: Store | null = local()): void {
  try {
    store?.removeItem(CALLS_KEY);
  } catch {
    /* nothing it holds can be cleared */
  }
  changed();
}

/** Runs `fn` whenever the list changes, here or in another tab. Returns an
 *  unsubscribe, so it can be an effect body. */
export function onCalls(fn: () => void): () => void {
  const other = (e: StorageEvent) => {
    // A null key is the whole of storage cleared.
    if (e.key === null || e.key === CALLS_KEY) fn();
  };
  window.addEventListener(CHANGED, fn);
  window.addEventListener("storage", other);
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener("storage", other);
  };
}

const JUST_NOW_MS = 10 * 60_000;
const MONTH_AR = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

/** «٥:٣٠ م», on Kuwait's clock whatever the device's says. */
function clock(at: number): string {
  const d = new Date(at + 3 * 3600_000);
  const h = d.getUTCHours();
  return `${toArabicDigits(h % 12 || 12)}:${toArabicDigits(String(d.getUTCMinutes()).padStart(2, "0"))} ${h < 12 ? "ص" : "م"}`;
}

/** When a call was, the way it is said: «قبل شوي», «اليوم ٥:٣٠ م», «أمس», the
 *  day's name inside a week, and the date after that. */
export function callWhen(at: number, now = Date.now()): string {
  if (now - at < JUST_NOW_MS) return "قبل شوي";
  const day = kuwaitDay(new Date(at));
  const today = kuwaitDay(new Date(now));
  if (day === today) return `اليوم ${clock(at)}`;
  if (day === addDays(today, -1)) return "أمس";
  if (day > addDays(today, -7)) return WEEKDAY_AR[weekday(day)];
  const [, m, d] = day.split("-").map(Number);
  return `${toArabicDigits(d)} ${MONTH_AR[m - 1]}`;
}
