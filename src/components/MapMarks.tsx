"use client";

import { PinShape } from "@/components/MapPin";
import { DOT_PX, PIN_GROWN, PIN_PX, nameBox, pinTip, type Mark, type Spot } from "@/lib/map-marks";
import type { Place } from "@/lib/places";

/**
 * The places of a map, drawn as `layMarks` decided: pins, dots, and names.
 *
 * A drawing and nothing else, unless the caller hands it pins of its own
 * (`pin`): a finger is answered by `markAt`, from where it landed, and the
 * places are links in the row beside the map. So it is hidden from a screen
 * reader, which would otherwise hear every place twice.
 */

/** 11px, the site's smallest: two lines at the most, no wider than NAME_W. */
const NAME_PX = 11;
const NAME_LINE = 13;
const NAME_W = 104;
const sizes = new Map<string, { w: number; h: number }>();
let pen: CanvasRenderingContext2D | null = null;

/** The room a name takes. Measured in the page's own type, once per name. */
export function nameSize(name: string): { w: number; h: number } {
  const had = sizes.get(name);
  if (had) return had;
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return { w: NAME_W, h: NAME_LINE * 2 };
  pen.font = `600 ${NAME_PX}px ${getComputedStyle(document.body).fontFamily}`;
  const line = (s: string) => Math.ceil(pen!.measureText(s).width);
  // Filled the way the browser will fill it: word by word, breaking at NAME_W.
  let w = 0;
  let now = "";
  let lines = 1;
  for (const word of name.split(" ")) {
    const longer = now ? `${now} ${word}` : word;
    if (now && line(longer) > NAME_W) {
      lines++;
      now = word;
    } else now = longer;
    w = Math.max(w, line(now));
  }
  const size = { w: Math.min(w + 2, NAME_W + 2), h: NAME_LINE * Math.min(lines, 2) };
  sizes.set(name, size);
  return size;
}

/**
 * The mark under a finger sinks while the finger is down, as the pins did when
 * a finger could reach their links (the owner's yes, 1 November). The frame
 * reads every finger now, because a phone pulls a tap onto the nearest link, so
 * `:active` never gets to a pin and the frame has to say it. Written on the
 * element and not kept in state: a press must not draw 52 pins again.
 */
export function pressMarks(slugAt: (x: number, y: number) => string | null) {
  type Press = React.PointerEvent<HTMLElement>;
  const held = (e: Press) => e.currentTarget.querySelector<HTMLElement>("[data-held]");
  const up = (e: Press) => held(e)?.removeAttribute("data-held");
  return {
    onPointerDown: (e: Press) => {
      up(e);
      if (e.pointerType === "mouse" || (e.target as Element).closest("a, button")) return;
      const box = e.currentTarget.getBoundingClientRect();
      const slug = slugAt(e.clientX - box.left, e.clientY - box.top);
      if (slug) e.currentTarget.querySelector(`[data-slug="${slug}"]`)?.setAttribute("data-held", `${e.clientX} ${e.clientY}`);
    },
    // A finger that moves is moving the map.
    onPointerMove: (e: Press) => {
      const at = held(e)?.dataset.held?.split(" ").map(Number);
      if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10) up(e);
    },
    onPointerUp: up,
    onPointerCancel: up,
    onPointerLeave: up,
  };
}

export default function MapMarks({
  places,
  spots,
  marks,
  active,
  grown = PIN_GROWN,
  pin,
}: {
  places: Place[];
  spots: Spot[];
  marks: Mark[];
  /** The place being pointed at, by its position in `places`; -1 for none. */
  active: number;
  grown?: number;
  /** The caller's own pin for a place, standing at its spot: a link, on the
   *  maps that sit in a page. */
  pin?: (place: Place, spot: Spot) => React.ReactNode;
}) {
  const tip = pinTip(PIN_PX);
  return (
    <>
      {places.map((p, i) => {
        const s = spots[i];
        const m = marks[i];
        const on = i === active;
        const foot = s.approx ? { x: PIN_PX / 2, y: PIN_PX / 2 } : tip;
        const box = m.name ? nameBox(s, on ? grown : 1) : null;
        return (
          <span
            key={p.slug}
            data-mark={m.pin ? "pin" : "dot"}
            data-slug={p.slug}
            data-on={on || undefined}
            // Physical left/top: the page is RTL, geography is not.
            style={{ left: s.x, top: s.y, zIndex: on ? 3 : m.pin ? 2 : 1 }}
            className="absolute data-held:[--held:0.95]"
          >
            {m.pin && pin ? (
              pin(p, s)
            ) : m.pin ? (
              <span
                aria-hidden="true"
                style={{
                  width: PIN_PX,
                  height: PIN_PX,
                  left: -foot.x,
                  top: -foot.y,
                  // From the tip, so a pin grows without leaving its place.
                  transformOrigin: `${foot.x}px ${foot.y}px`,
                  scale: `calc(${on ? grown : 1} * var(--held, 1))`,
                }}
                className={`absolute grid place-items-center rounded-full text-white transition-[scale] duration-200 ${on ? "drop-shadow-lg" : ""}`}
              >
                <PinShape slug={p.slug} size={PIN_PX} approx={s.approx} />
              </span>
            ) : (
              <span
                aria-hidden="true"
                style={{ width: DOT_PX, height: DOT_PX, left: -DOT_PX / 2, top: -DOT_PX / 2 }}
                className="absolute rounded-full border-2 border-white bg-coral-600 shadow-xs"
              />
            )}
            {box && (
              <span
                aria-hidden="true"
                data-name=""
                // Over a chosen pin and its ring (MapPin, 1000), which starts 4px
                // above the name and was drawn across the words: «المركز
                // العلمي» read «المر … لمي» in سالم's chat.
                style={{ left: box.x - s.x, top: box.y - s.y, width: box.w, fontSize: NAME_PX, lineHeight: `${NAME_LINE}px`, zIndex: 1001 }}
                className={`map-name absolute text-center font-semibold ${on ? "map-name-on text-white" : "text-ink-900"}`}
              >
                {/* The clip is at the padding's edge: the bowls of ج ح خ ع reach
                    2px under their line, and were cut flat. */}
                <span className="line-clamp-2 pb-0.5">{p.nameAr}</span>
              </span>
            )}
          </span>
        );
      })}
    </>
  );
}
