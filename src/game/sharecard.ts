// The result card a player can share: a picture of a clean lap, a drift
// score or a battle win, with the car, the number and the game's name in
// English and Arabic.
//
// Everything in here is deliberate about what it leaves out. A card carries
// the player's chosen display name and nothing else: no account id, no
// save id, no network token. The share id is random and unguessable, so a
// shared result can be linked without revealing whose it is.

export type ShareKind = "lap" | "drift" | "battle";

export interface ShareResult {
  kind: ShareKind;
  /** The car's English and Arabic names. */
  carName: string;
  carNameAr: string;
  /** The number the card is about: a lap time (m:ss.s), a drift score, or
   *  "WON" for a battle. Already formatted by the caller. */
  value: string;
  /** The player's chosen display name, if they chose one. */
  playerName?: string;
  /** ISO date of the result, shown as the day it happened. */
  date: string;
}

const KIND_LABEL: Record<ShareKind, { en: string; ar: string }> = {
  lap: { en: "Clean lap", ar: "لفة نظيفة" },
  drift: { en: "Drift score", ar: "نقاط الانحراف" },
  battle: { en: "Battle won", ar: "فزت بالمواجهة" },
};

export const SHARE_GAME = { en: "Night Racers", ar: "متسابقو الليل" };

/** The card's text, in both languages, in reading order. Pure. */
export function shareLines(r: ShareResult): { title: string; value: string; car: string; sub: string; game: string } {
  const label = KIND_LABEL[r.kind];
  const who = r.playerName?.trim() ? ` · ${r.playerName.trim()}` : "";
  return {
    title: `${label.en} · ${label.ar}`,
    value: r.value,
    car: `${r.carName} · ${r.carNameAr}`,
    sub: `${r.date}${who}`,
    game: `${SHARE_GAME.en} · ${SHARE_GAME.ar}`,
  };
}

/**
 * A random share id: 16 bytes, base64url, so about 128 bits and no
 * ordering a stranger could walk. Uses the platform's CSPRNG, which both
 * the browser and Node provide.
 */
export function newShareId(random: (n: number) => Uint8Array = defaultRandom): string {
  const b = random(16);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function defaultRandom(n: number): Uint8Array {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/** Draw the card onto a 2D context. Size is fixed at 1200x630, the
 *  Open Graph size, so the same picture serves as a link preview. */
export function drawShareCard(ctx: CanvasRenderingContext2D, r: ShareResult): void {
  const W = 1200, H = 630;
  const t = shareLines(r);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0a0d13");
  g.addColorStop(1, "#1a1f2b");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#f5a623";
  ctx.fillRect(60, 60, 8, H - 120);
  ctx.fillStyle = "#e8eaf0";
  ctx.textBaseline = "top";
  ctx.font = "600 34px system-ui, sans-serif";
  ctx.fillText(t.title, 100, 70);
  ctx.font = "bold 150px system-ui, sans-serif";
  ctx.fillText(t.value, 100, 150, W - 200);
  ctx.font = "44px system-ui, sans-serif";
  ctx.fillStyle = "#c9ced9";
  ctx.fillText(t.car, 100, 360, W - 200);
  ctx.font = "30px system-ui, sans-serif";
  ctx.fillStyle = "#8a8f9c";
  ctx.fillText(t.sub, 100, 430, W - 200);
  ctx.font = "bold 36px system-ui, sans-serif";
  ctx.fillStyle = "#f5a623";
  ctx.fillText(t.game, 100, 520, W - 200);
}

/** The card as a PNG data URL, for the Web Share API or a download. */
export function shareCardDataUrl(r: ShareResult): string {
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 630;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  drawShareCard(ctx, r);
  return c.toDataURL("image/png");
}
