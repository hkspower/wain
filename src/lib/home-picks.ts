import { dayPart, type DayPart } from "@/lib/find-moment";
import { isSummerMonth } from "@/lib/kuwait-time";

/**
 * The home page's three quick picks under the hero, by the hour and the season
 * in Kuwait (owner, 9 December). Every word is from the starter list the owner
 * approved the same day; each opens /search with that word.
 *
 * Chosen by running each word through the real answer at every part of the
 * day, winter and summer (tests/home-picks.test.mjs holds it at all 288
 * moments): each answers at least three places of its own, and nothing on the
 * sea is offered by day in summer — /find's examples keep the same rule.
 * «بحر عقب المغرب» is on the approved list and left out for now: the search
 * answered it with «ما عندي «عقب» و«المغرب» بالضبط» (9 December), a note
 * about words the visitor never typed.
 *
 * No catalogue import: this runs on the home page, whose only client code is
 * the sun and these picks.
 */
const PICKS: Record<DayPart, { winter: readonly string[]; summer: readonly string[] }> = {
  morning: { winter: ["ريوق", "مول مكيّف", "مشي على البحر"], summer: ["ريوق", "مول مكيّف", "غدا"] },
  noon: { winter: ["غدا", "مول مكيّف", "مشي على البحر"], summer: ["غدا", "مول مكيّف", "مول"] },
  evening: { winter: ["عشا", "مول", "مشي على البحر"], summer: ["عشا", "مول مكيّف", "مول"] },
  night: { winter: ["عشا", "سهرة", "مول"], summer: ["عشا", "سهرة", "مشي على البحر"] },
};

/** Three picks for this hour (0–23) and month (0–11), in Kuwait. */
export function picksFor(hour: number, month: number): readonly string[] {
  const slot = PICKS[dayPart(hour)];
  return isSummerMonth(month) ? slot.summer : slot.winter;
}
