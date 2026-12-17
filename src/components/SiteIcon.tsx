import { createElement, type ReactNode } from "react";
import { SITE_ICONS, iconNameFor } from "@/lib/site-icons";

// The website's icons (src/lib/site-icons.ts), drawn from the pack's own markup
// so the page, the SVG files and the sprite cannot drift apart. The markup is
// plain strings written in this repo (path, circle, ellipse, rect, line and
// polyline with simple attributes), parsed once per icon into React elements.
// A line icon takes the text colour; a solid one (the rating star) fills with
// it too; the flag of Kuwait carries its own colours.

const TAG = /<(path|circle|ellipse|rect|line|polyline)\b([^>]*?)\/>/g;
const ATTR = /([a-zA-Z-]+)="([^"]*)"/g;
const camel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

const cache = new Map<string, ReactNode[]>();

function shapes(name: string): ReactNode[] {
  const hit = cache.get(name);
  if (hit) return hit;
  const def = SITE_ICONS[name];
  const out: ReactNode[] = [];
  let m: RegExpExecArray | null;
  let i = 0;
  TAG.lastIndex = 0;
  while ((m = TAG.exec(def.body))) {
    const props: Record<string, string> = { key: String(i++) };
    let a: RegExpExecArray | null;
    ATTR.lastIndex = 0;
    while ((a = ATTR.exec(m[2]))) props[camel(a[1])] = a[2];
    out.push(createElement(m[1], props));
  }
  cache.set(name, out);
  return out;
}

/** True for the size-3 and size-4 icons (12 to 16 px). */
function smallSize(className: string): boolean {
  const m = /\bsize-(\d+(?:\.\d+)?)\b/.exec(className);
  return !!m && Number(m[1]) <= 4;
}

export default function SiteIcon({
  name,
  emoji,
  className = "size-5",
  label,
}: {
  /** An icon in the pack, by name. */
  name?: string;
  /** Or the emoji it replaces, as the site's data carries it. */
  emoji?: string;
  className?: string;
  /** Spoken name for an icon that stands alone; left out, the icon is decoration. */
  label?: string;
}) {
  const key = name ?? (emoji ? iconNameFor(emoji) : undefined);
  const def = key ? SITE_ICONS[key] : undefined;
  // An emoji the pack does not cover stays as text rather than vanishing.
  if (!def || !key) return emoji ? <span aria-hidden={label ? undefined : true}>{emoji}</span> : null;
  return (
    <svg
      viewBox="0 0 24 24"
      fill={def.fill && !def.colour ? "currentColor" : "none"}
      stroke={def.colour ? undefined : "currentColor"}
      // A 24-unit line at 1.8 is about a pixel on a 14 px icon and fades on a phone; the small
      // sizes get a heavier stroke so they read at the size they are drawn.
      strokeWidth={smallSize(className) ? 2.3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block shrink-0 align-[-0.2em] ${className}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {shapes(key)}
    </svg>
  );
}
