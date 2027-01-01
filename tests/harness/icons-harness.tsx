/**
 * Every icon on one page, so they can be measured and looked at.
 *
 * Icons go wrong in ways that reading the source does not reveal: one glyph
 * optically larger than the rest so a row of them looks ragged, a mark that is
 * black on a chip that has just turned black, a shape that simply does not read
 * as the thing it names. All of that needs rendering.
 */
import type React from "react";
import { createRoot } from "react-dom/client";
import * as outline from "@/components/icons";
import * as rare from "@/components/icons-rare";
import * as category from "@/components/icons-category";
import * as solid from "@/components/icons-tabs";

type Icon = (p: { className?: string }) => React.ReactElement;
export type Kind = "outline" | "fact" | "category" | "solid";
/** What is true of a place: in icons-rare.tsx with the outlines, and in two colours
 *  like its kind. By name, so an outline that takes a colour by mistake is told so. */
const FACTS = ["IconBoth", "IconCoins", "IconCool", "IconKids", "IconOutdoors", "IconParking", "IconShisha"];
const of = (kind: Kind, ...files: object[]) =>
  files
    .flatMap((f) => Object.entries(f as Record<string, Icon>))
    .filter(([name]) => /^Icon[A-Z]/.test(name))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, Icon]) => ({ name, Icon, kind: FACTS.includes(name) ? ("fact" as const) : kind }));
const ALL = [...of("outline", outline, rare), ...of("category", category), ...of("solid", solid)];

export type Row = {
  name: string; kind: Kind; x: number; y: number; w: number; h: number; nodes: number; area: number;
  /** How wide it is with its line counted. */
  wide: number;
  /** Line weights other than the set's own 2. */
  weights: number[];
  /** Every colour written into it, by token, besides currentColor. */
  colours: string[];
  /** Filled all over in its own line's colour: a star, a pause. */
  filled: boolean;
  /** Black marks that do not lie whole on a fill of its own, clear of the outline. */
  stray: string[];
  /** Yellow cut out of a solid one that runs past its edge, in percent of the box. */
  spill: number;
  /** How much of the 24 by 24 box is line, sun and sea, in percent. */
  ink: number; sun: number; sea: number;
  /** How dark it is as the tab bar draws it: the mean drop in lightness over the box. */
  dark: number;
};
declare global {
  interface Window {
    measure: () => Promise<Row[]>;
  }
}

const SUN = "--color-sun-300";
const SEA = "--color-sea-400";
const INK = "--color-ink-900";
/** What a shape is painted with: a token's name, a plain colour, or null for currentColor and none.
 *  The site paints a drawing red over its token (`var(--art-sea, var(--color-sea-400))`), and this
 *  page, like the app, has no such rule: the token under it is what it is painted with here. */
const paint = (el: SVGElement, prop: "fill" | "stroke") => {
  const v = el.style.getPropertyValue(prop) || el.getAttribute(prop) || "";
  const name = /^var\(--art-[\w-]+,\s*var\((--[\w-]+)/.exec(v) ?? /^var\((--[\w-]+)/.exec(v);
  return name?.[1] ?? (v && v !== "none" && v !== "currentColor" ? v : null);
};
/** On the tab bar a piece is cut out of the solid shape by drawing over it in the
 *  bar's own sun, so it is not part of what the icon is the size of. */
const isCut = (el: SVGElement) => paint(el, "stroke") === SUN;

const PX = 96;
const token = (t: string) => getComputedStyle(document.documentElement).getPropertyValue(t).trim();
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The icon at 96px on a ground, as pixels. */
async function pixels(svg: SVGSVGElement, ink: string, ground: string) {
  const el = svg.cloneNode(true) as SVGSVGElement;
  el.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  el.setAttribute("width", String(PX));
  el.setAttribute("height", String(PX));
  // An image has no stylesheet: each var() becomes what it comes to, the innermost first.
  let text = new XMLSerializer().serializeToString(el).replace(/currentColor/g, ink);
  for (let before = ""; before !== text; ) {
    before = text;
    text = text.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (_, t, otherwise) => token(t) || (otherwise ?? ""));
  }
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(text)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = PX;
  const g = c.getContext("2d")!;
  g.fillStyle = ground;
  g.fillRect(0, 0, PX, PX);
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, PX, PX).data;
}

/** What share of the box each colour ends up on. */
async function shares(svg: SVGSVGElement, ground: string) {
  const d = await pixels(svg, token(INK), ground);
  const named = { ink: rgb(token(INK)), sun: rgb(token(SUN)), sea: rgb(token(SEA)), ground: rgb(ground) };
  const n = { ink: 0, sun: 0, sea: 0, ground: 0 };
  for (let i = 0; i < d.length; i += 4) {
    let best: keyof typeof n = "ground", least = Infinity;
    // The ground last: where it is the sun itself, the sun is not the icon's.
    for (const k of ["ink", "sun", "sea", "ground"] as const) {
      const [r, gr, b] = named[k];
      const far = (d[i] - r) ** 2 + (d[i + 1] - gr) ** 2 + (d[i + 2] - b) ** 2;
      if (far <= least) { least = far; best = k; }
    }
    n[best]++;
  }
  const pct = (k: keyof typeof n) => +((100 * n[k]) / (PX * PX)).toFixed(1);
  return { ink: pct("ink"), sun: pct("sun"), sea: pct("sea") };
}

/** Lightness as the eye has it (CIE L*), 0 to 100. */
const lightness = (r: number, g: number, b: number) => {
  const [x, y, z] = [r, g, b].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * x + 0.7152 * y + 0.0722 * z;
  return lum > 0.008856 ? 116 * Math.cbrt(lum) - 16 : 903.3 * lum;
};
/** AppTabBar's own colours: the tab you are on is black on the sun, the rest grey on the bar. */
async function darkness(svg: SVGSVGElement, on: boolean) {
  const ground = token(on ? SUN : "--color-sand-50");
  const d = await pixels(svg, token(on ? INK : "--color-ink-500"), ground);
  const [r, g, b] = rgb(ground);
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += lightness(r, g, b) - lightness(d[i], d[i + 1], d[i + 2]);
  return +(sum / (PX * PX)).toFixed(1);
}

const stroked = (el: SVGElement) => el.getAttribute("stroke") !== "none" && el.style.stroke !== "none";
/**
 * A mark drawn in black, not in currentColor, is one that lies on a fill: the
 * seeds on a bun. Off the fill it is there on a white chip and gone on the black
 * one, and across the outline it cuts the outline in two there: so every point of
 * it, and its own thickness round that point, is looked up against the fills and
 * the lines drawn before it, less the lines a later fill has covered.
 */
function strays(parts: SVGGeometryElement[]) {
  const out: string[] = [];
  parts.forEach((el, i) => {
    const drawn = paint(el, "stroke") === INK;
    if (!drawn && paint(el, "fill") !== INK) return;
    const under = parts.slice(0, i);
    const filled = (els: SVGGeometryElement[], p: DOMPoint) => els.some((u) => paint(u, "fill") && paint(u, "fill") !== INK && u.isPointInFill(p));
    const crossed = (p: DOMPoint) => under.some((l, j) => stroked(l) && !paint(l, "stroke") && l.isPointInStroke(p) && !filled(under.slice(j + 1), p));
    const len = el.getTotalLength();
    // A shade inside its edge: a mark may touch the line, as a mouth in a corner does.
    const r = drawn ? 0.85 : 0;
    const round = r ? [0, 1, 2, 3, 4, 5, 6, 7].map((a) => [r * Math.cos((a * Math.PI) / 4), r * Math.sin((a * Math.PI) / 4)]) : [[0, 0]];
    for (let k = 0; k <= 40; k++) {
      const at = el.getPointAtLength((len * k) / 40);
      const near = round.map(([dx, dy]) => new DOMPoint(at.x + dx, at.y + dy));
      if (near.some((p) => !filled(under, p) || crossed(p))) {
        out.push(`${at.x.toFixed(1)},${at.y.toFixed(1)}`);
        break;
      }
    }
  });
  return out;
}

/**
 * How much of what is cut out of a solid one lies outside it. On the sun nobody
 * sees that; but the pill under it takes 200ms to turn yellow, and for that long a
 * door painted past the foot of the house hung out of it.
 */
async function spilt(svg: SVGSVGElement) {
  const bare = svg.cloneNode(true) as SVGSVGElement;
  for (const el of bare.querySelectorAll<SVGGeometryElement>("path")) if (isCut(el)) el.remove();
  const [whole, cut] = await Promise.all([bare, svg].map((s) => pixels(s, token(INK), "#ffffff")));
  let n = 0;
  for (let i = 0; i < whole.length; i += 4) if (whole[i + 2] > 200 && whole[i] > 200 && cut[i + 2] < 150) n++;
  return +((100 * n) / (PX * PX)).toFixed(1);
}

window.measure = () =>
  Promise.all(
    ALL.map(async ({ name, kind }) => {
      const svg = document.querySelector<SVGSVGElement>(`#i-${name} svg`)!;
      const parts = [...svg.querySelectorAll<SVGGeometryElement>("path, circle, rect, ellipse, line")];
      // getBBox is the geometry only; stroke width is not included, which is what
      // we want — the question is where the shape sits on the 24-unit grid.
      const boxes = parts.filter((p) => !isCut(p)).map((p) => p.getBBox());
      const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
      const w = Math.max(...boxes.map((b) => b.x + b.width)) - x, h = Math.max(...boxes.map((b) => b.y + b.height)) - y;
      const own = (el: Element) => Number(el.getAttribute("stroke-width") ?? 2);
      const edges = parts.filter((p) => !isCut(p)).flatMap((p) => {
        const b = p.getBBox(), half = stroked(p) ? parseFloat(getComputedStyle(p).strokeWidth) / 2 : 0;
        return [b.x - half, b.x + b.width + half];
      });
      return {
        name, kind,
        x: +x.toFixed(2), y: +y.toFixed(2), w: +w.toFixed(2), h: +h.toFixed(2),
        wide: +(Math.max(...edges) - Math.min(...edges)).toFixed(1),
        nodes: parts.length,
        area: +(w * h).toFixed(1),
        weights: [...new Set([own(svg), ...parts.filter((p) => !isCut(p)).map(own)])].filter((n) => n !== 2),
        colours: [...new Set(parts.flatMap((p) => [paint(p, "fill"), paint(p, "stroke")]).filter((c): c is string => !!c))],
        filled: [svg, ...parts].some((p) => p.getAttribute("fill") === "currentColor") && parts.every((p) => (p.getAttribute("fill") ?? svg.getAttribute("fill")) === "currentColor"),
        stray: strays(parts),
        spill: kind === "solid" ? await spilt(svg) : 0,
        ...(await shares(svg, kind === "solid" ? token(SUN) : "#ffffff")),
        dark: await darkness(svg, kind === "solid"),
      };
    })
  );

const Row = ({ kind, id, on }: { kind: Kind; id?: boolean; on: string }) => (
  <div className={`row ${on}`}>
    {ALL.filter((i) => i.kind === kind).map(({ name, Icon }) => (
      <figure key={name} id={id ? `i-${name}` : undefined}>
        <Icon className="ic" />
        <figcaption>{name.replace("Icon", "")}</figcaption>
      </figure>
    ))}
  </div>
);

function Sheet() {
  return (
    <div>
      <Row kind="outline" id on="white" />
      {/* On a chip, and on the chip that is chosen: the outline turns with it. */}
      <Row kind="category" id on="white" />
      <Row kind="category" on="black" />
      <Row kind="fact" id on="white" />
      <Row kind="fact" on="black" />
      <Row kind="solid" id on="sun" />
      {/* A run at text size, which is how most of them are actually seen:
          inline beside a label, where a ragged set is most obvious. */}
      <p className="inline-run">
        {ALL.filter((i) => i.kind !== "solid").map(({ name, Icon }) => (
          <span key={name}>
            <Icon className="ic-sm" />
          </span>
        ))}
      </p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Sheet />);
