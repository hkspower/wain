import { dayPart, type DayPart } from "@/lib/find-moment";
import { isSummerMonth, kuwaitHour, kuwaitMonth } from "@/lib/kuwait-time";

/**
 * What to look for at this hour, for a box nobody has typed in: breakfast in
 * the morning, the sunset in the evening. In summer nothing under the sun is
 * offered by day (find-moment.ts has the same rule for /find).
 */
const IDEAS: Record<DayPart, { rest: string[]; summer: string[] }> = {
  morning: {
    rest: ["ريوق", "قهوة هادية", "تمشية", "طلعة مع العيال", "سوق", "متحف"],
    // «قهوة هادية» is the cafés on the sea first, and it is hot by nine.
    summer: ["ريوق", "قهوة", "مول", "طلعة مع العيال", "متحف", "مكان مكيّف"],
  },
  noon: {
    rest: ["غدا", "أكل كويتي", "قهوة هادية", "طلعة مع العيال", "مول", "متحف"],
    summer: ["غدا", "أكل كويتي", "مول", "مكان مكيّف", "طلعة مع العيال", "متحف"],
  },
  evening: {
    rest: ["عشا على البحر", "غروب", "قهوة هادية", "طلعة مع العيال", "سوق", "سهرة"],
    summer: ["عشا على البحر", "قهوة هادية", "مول", "طلعة مع العيال", "سوق", "سهرة"],
  },
  night: {
    rest: ["عشا", "سهرة", "قهوة", "شيشة", "على البحر", "برجر"],
    summer: ["عشا", "سهرة", "قهوة", "شيشة", "على البحر", "مول"],
  },
};

export function searchIdeas(hour: number = kuwaitHour(), month: number = kuwaitMonth()): string[] {
  return IDEAS[dayPart(hour)][isSummerMonth(month) ? "summer" : "rest"];
}
