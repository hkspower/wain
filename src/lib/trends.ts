/**
 * What is on in Kuwait, and what people are going to («and trands at kuwait»,
 * 23 December 2026).
 *
 * The records are data/trends.json, with their sources and what must not be
 * said; `npm run place-facts` writes trends.g.ts from it. Every one carries an
 * end, or goes quiet by itself three months after it was last looked at: a list
 * nobody has opened since the winter must not send anybody to a tent that has
 * been folded away. Read it through `liveTrends`, never through TRENDS.
 *
 * Ramadan, Gergean and Eid are never a date without «متوقّع»: the moon decides.
 *
 * Nothing here may import the catalogue; `placeSlug` is a link to it.
 */
import { kuwaitDay } from "./kuwait-time";
import { TRENDS } from "./trends.g";

export { TRENDS };

export type TrendKind = "event" | "season" | "food" | "place" | "sport";

export interface Trend {
  id: string;
  titleAr: string;
  whatAr: string;
  whereAr: string;
  whenAr?: string;
  /** Kuwait's days, both included: «2026-12-26». */
  from?: string;
  until?: string;
  kind: TrendKind;
  /** The guide's own page for where it happens. */
  placeSlug?: string;
  /** Without the @. */
  instagram?: string;
  url?: string;
  /** The day it was last looked at. */
  checked: string;
}

const addDays = (day: string, days: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Three months after it was looked at, a thing with no end stops being offered. */
const quietFrom = (checked: string) => {
  const d = new Date(`${checked}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 3);
  return d.toISOString().slice(0, 10);
};

/** Everything still worth telling somebody: what has an end first, the soonest
 *  to end in front, then what has none. Some of it has not started yet. */
export function liveTrends(now: Date = new Date()): Trend[] {
  const today = kuwaitDay(now);
  const live = TRENDS.filter((t) => (t.until ? t.until >= today : quietFrom(t.checked) > today));
  const ends = live.filter((t) => t.until).sort((a, b) => a.until!.localeCompare(b.until!) || (a.from ?? "").localeCompare(b.from ?? ""));
  return [...ends, ...live.filter((t) => !t.until)];
}

/** What somebody can go to in the next `days` days, today included: «هالأسبوع»
 *  is 7, «الحين» is 1. */
export function trendsWithin(now: Date = new Date(), days = 7): Trend[] {
  const last = addDays(kuwaitDay(now), days - 1);
  return liveTrends(now).filter((t) => !t.from || t.from <= last);
}
