/**
 * The logo, for the scripts that draw it outside React: the share cards and the
 * design boards. Read from the component every page draws, and compared with
 * the owner's own files on the way in, so none of the three can drift.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const COMPONENT = read("src/components/WainLogo.tsx");

const grab = (re, what) => {
  const m = COMPONENT.match(re);
  if (!m) throw new Error(`logo: could not find ${what} in WainLogo.tsx`);
  return m[1];
};
const LETTERS = grab(/const LETTERS =\s*"([^"]+)"/, "the letters");
const PIN = grab(/const PIN =\s*"([^"]+)"/, "the pin");
for (const [file, shape] of [["wain-arabic-colour", LETTERS], ["wain-pin-colour", PIN]]) {
  if (!read(`brand-source/logo/${file}.svg`).includes(`d="${shape}"`)) {
    throw new Error(`logo: WainLogo.tsx no longer draws brand-source/logo/${file}.svg`);
  }
}
/** `light`, `dark` or `white`: the ground it stands on (WainLogo.tsx). */
const tone = (name, of) => grab(new RegExp(`const ${of} = \\{[^}]*\\b${name}: "([^"]+)"`), `the ${name} ${of}`);

const svg = (box, w, h, inner) =>
  `<svg viewBox="${box}" style="width:${w}px;height:${h}px;flex:none;" aria-hidden="true">${inner}</svg>`;

/** The word, `width` px wide. The owner's smallest is 56. */
export const logoWord = (width, on) =>
  svg("0 -270 974 443.4", width, Math.round((width * 443.4) / 974),
    `<path d="${LETTERS}" fill="${tone(on, "INK")}"></path>` +
    `<path d="${PIN}" transform="translate(670 -270)" fill="${tone(on, "RED")}" fill-rule="evenodd"></path>`);

/** The pin alone, `height` px tall, for a space too small for the word. */
export const logoPin = (height, on) =>
  svg("0 0 304 443.4", Math.round((height * 304) / 443.4), height,
    `<path d="${PIN}" fill="${tone(on, "RED")}" fill-rule="evenodd"></path>`);
