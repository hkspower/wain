/**
 * The site's colours, for a page or a file that has none of its stylesheet.
 *
 * The two-colour icons (src/components/icons-category.tsx) are painted with
 * tokens: `fill: var(--color-sun-300)`. The scripts draw them on a bare page, and
 * write them into files that a design tool reads, and in both a token is nothing:
 * the fill goes and only the outline is left, with no error anywhere.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** `--color-sun-300` → `#ffc93c`, out of theme.css itself. */
export function colourTokens(root) {
  const css = readFileSync(join(root, "src/app/theme.css"), "utf8");
  const found = [...css.matchAll(/^\s*(--color-[a-z0-9-]+)\s*:\s*(#[0-9a-f]{6});/gim)].map((m) => [m[1], m[2]]);
  if (!found.length) throw new Error("theme.css: no colours found");
  return Object.fromEntries(found);
}

/** For a page: the tokens where the site has them. */
export const rootBlock = (tokens) => `:root{${Object.entries(tokens).map(([k, v]) => `${k}:${v}`).join(";")}}`;

/** For a file: each token written out as its colour. */
export const painted = (svg, tokens) => svg.replace(/var\((--color-[\w-]+)\)/g, (all, name) => tokens[name] ?? all);
