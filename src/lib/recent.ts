/**
 * The last few things searched for, so a second visit starts where the first
 * one was. On this device and nowhere else, and emptied from the search box
 * itself («امسحها»); /privacy says both.
 */
const KEY = "wain:recent";
const MAX = 6;

export function recentQuestions(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((w): w is string => typeof w === "string" && !!w.trim()).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** The newest first, each once. */
export function rememberQuestion(asked: string): void {
  const words = asked.trim().replace(/\s+/g, " ").slice(0, 60);
  if (words.length < 2) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([words, ...recentQuestions().filter((w) => w !== words)].slice(0, MAX)));
  } catch {
    /* private mode: nothing is kept, and nothing else changes */
  }
}

export function forgetQuestions(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* as above */
  }
}
