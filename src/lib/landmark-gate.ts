/**
 * Whether a generated landmark picture may be shown.
 *
 * The pictures of «معالم الكويت» (scripts/gen-landmarks.mjs) were built on
 * drawn stand-ins, because the real ones could not be generated yet, and a
 * drawing must not reach the live site where the owner asked for a realistic
 * picture. All eight are real since 2 January, and this still holds for the next
 * one: a place whose picture is not ready keeps its drawing, on its card and at
 * the top of its page. (The slideshow is all or nothing, which the generator
 * decides: landmark-slides.g.ts.)
 *
 * A preview build (NEXT_PUBLIC_SHOW_STANDINS=1) shows the stand-ins, marked,
 * so the layout can be judged before the pictures exist. `--prune-out` and
 * deploy:plan keep such a build from shipping.
 *
 * Nothing here may import a data file: PlaceCard reaches the browser, and so
 * would whatever this imported.
 */
export const SHOW_STANDINS = process.env.NEXT_PUBLIC_SHOW_STANDINS === "1";

export function shown(picture: { source: string }): boolean {
  return picture.source === "ai" || SHOW_STANDINS;
}
