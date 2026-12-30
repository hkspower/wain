/**
 * Wain icon system.
 *
 * Every icon is drawn on a 24px grid with 2px rounded strokes and no fill, so
 * the whole set reads as one family and stays crisp at any rendering scale. It
 * was 1.5 until 23 December: beside the new logo's heavy letters the set looked
 * like somebody else's.
 *
 * ## Outline only, since 2 October
 *
 * The set used to carry a duotone wash — a second fill at 15% under each
 * outline. It went on request («use updated icons»): a clean outline, the
 * weight of the stroke and nothing under it. Two exceptions stay solid on
 * purpose, IconStar and IconPinSolid, because a rating and a selected pin are
 * read by their fill; and a few accents (the compass needle, the target's
 * centre) are solid because they are a point, not a shape.
 *
 * The wash had already taught one lesson worth keeping for any fill that comes
 * back: drawn as a second copy of the outline it drifts — IconPalm's underlay
 * ended up 0.6 units off its own outline and rendered as a smear. One path
 * carrying both `fill-opacity` and the stroke cannot disagree with itself.
 *
 * ## Sizes
 *
 * Most glyphs are drawn to about 17 of the 24 units and centred on the grid,
 * so a row of them looks level. Linear marks — arrows, the tick, the cross —
 * are deliberately shorter: a horizontal arrow drawn to full height would tower
 * over the label beside it. scripts/audit-icons.mjs measures this and knows
 * which is which.
 */
import { base, dot, line, type IconProps } from "@/components/icon-kit";

export function IconPhone(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5 4h4l1.8 4.2-2.2 1.9a12.5 12.5 0 0 0 5.3 5.3l1.9-2.2L20 15v4a1.5 1.5 0 0 1-1.6 1.5C10.4 20 4 13.6 3.5 5.6A1.5 1.5 0 0 1 5 4Z" />
    </svg>
  );
}

/**
 * A call — the handset of IconPhone with two voice arcs where its open corner
 * is. This is what the small call button draws now. It drew شوق's face, which
 * says who you will talk to but not that a tap PLACES A CALL: on /search it
 * sat inside the query box beside the text and read as an avatar, not a
 * button with a consequence. The face stays where it is the right picture —
 * the call sheet, where she is already on the line.
 *
 * The arcs are `data-part="waves"`, the same way IconShouq exposes its eyes
 * and mouth, so globals.css can sound them while a call rings or she speaks
 * and the icon itself stays stateless.
 */
export function IconCall(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5 4h4l1.8 4.2-2.2 1.9a12.5 12.5 0 0 0 5.3 5.3l1.9-2.2L20 15v4a1.5 1.5 0 0 1-1.6 1.5C10.4 20 4 13.6 3.5 5.6A1.5 1.5 0 0 1 5 4Z" />
      <path data-part="waves" d="M13.5 7a3.5 3.5 0 0 1 3.5 3.5M13.5 3.5a7 7 0 0 1 7 7" />
    </svg>
  );
}

/** A typed chat — سالم's tab, and every way to write instead of call. */
export function IconChat(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 4.2h12a2.5 2.5 0 0 1 2.5 2.5v6.9a2.5 2.5 0 0 1-2.5 2.5h-5.6l-4.6 3.8v-3.8H6a2.5 2.5 0 0 1-2.5-2.5V6.7A2.5 2.5 0 0 1 6 4.2Z" />
      <path d={`${dot(8.4, 10.1)}${dot(12, 10.1)}${dot(15.6, 10.1)}`} />
    </svg>
  );
}

export function IconPinSolid(props: IconProps) {
  const { className = "size-5", ...rest } = props;
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden focusable={false} {...rest}>
      {/* Drawn to 17 units like the rest of the set. At its old 20 it was the
          tallest thing in the family and looked a size up from its neighbours. */}
      <path d="M12 3.5a6.1 6.1 0 0 0-6.1 6.1c0 4.4 6.1 10.9 6.1 10.9s6.1-6.5 6.1-10.9A6.1 6.1 0 0 0 12 3.5Zm0 8.6a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z" />
    </svg>
  );
}

export function IconGrid(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2.2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2.2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2.2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2.2" />
    </svg>
  );
}

export function IconTower(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Kuwait Towers as they stand: single spires, and the tall one carries
          TWO spheres, a small one over the large one. The small one is solid:
          at this weight a ring that size closes up on its own. The spire
          breaks where it meets a sphere rather than running through it, which
          at 16px read as «Φ». */}
      <path d="M8.8 2.4v1M8.8 15.4V21" />
      <circle cx="8.8" cy="5.2" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="8.8" cy="11.1" r="3.3" />
      <path d="M16.9 7.6v1.6M16.9 16.4V21" />
      <circle cx="16.9" cy="12.9" r="2.6" />
      <path d="M4.5 21h15" />
    </svg>
  );
}

export function IconCutlery(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Three tines. With only the outer two it read as a tuning fork. Fork
          and knife sit 5 to 19 wide: at 7 to 17.5 the pair put 30% less on
          the page than the rest of the set (audit:icons) and read as a
          lighter icon beside its neighbours. */}
      <path d="M5 3v6.2a2.5 2.5 0 0 0 5 0V3" />
      <path d="M7.5 3v5.2" />
      <path d="M7.5 11.7V21" />
      {/* Handle and spine first, then the blade's curve back to the spine.
          The blade's straight edge was left to its wash to draw; without the
          wash an open path read as a hook. */}
      <path d="M19 21V3c-2.2 1.3-3.3 3.6-3.3 6 0 2 1.2 3.2 3.3 3.4" />
    </svg>
  );
}

export function IconBurger(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 9.5C4 6.5 7.6 4.5 12 4.5s8 2 8 5H4Z" />
      <path d="M3.5 13h17" />
      <path d="M4 16.5h16c0 1.9-1.6 3.3-3.5 3.3h-9C5.6 19.8 4 18.4 4 16.5Z" />
      <path d={`${dot(8.5, 7)}${dot(12, 6.5)}${dot(15.5, 7)}`} />
    </svg>
  );
}

/** Arabic coffee pot (dallah) — more Kuwaiti than a latte cup. */
export function IconDallah(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9 8h6l1.2 9.5a2 2 0 0 1-2 2.5H9.8a2 2 0 0 1-2-2.5L9 8Z" />
      <path d="M9.2 8 8 5.5h8L14.8 8" />
      <path d="M11 3.5h2" />
      <path d="M12 3.5V2.6" />
      <path d="M16.6 10.5c1.7.3 2.9 1.3 2.9 2.7 0 1.1-.8 2-2.1 2.4" />
      <path d="M7.4 10.5C5.9 9.9 5 8.7 5 7.4" />
    </svg>
  );
}

/**
 * Date palm.
 *
 * Redrawn. The old one had five fronds sprouting from slightly different
 * points, each with a wash that had drifted off its outline, and they piled up
 * into a black smear that read as nothing at all. This is four fronds from one
 * crown, symmetrical, with a trunk that leans the way a date palm actually
 * does — legible down to 16px, which is the size it is mostly seen at.
 */
export function IconPalm(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Fronds are open strokes, not filled slivers. Drawn as closed shapes
          they were about two units across, and a 1.8 stroke centred on a
          two-unit shape fills it in completely — four of them merged into one
          black canopy that read as a mushroom. The tower is all-stroke for the
          same reason and is the clearest glyph in the set. */}
      <path d="M12 9.1c-2.5-2.5-5.4-2.7-7.9-.5" />
      <path d="M12 9.1c2.5-2.5 5.4-2.7 7.9-.5" />
      <path d="M12 9.1c-1-2.9-3.3-4.5-6.3-4.6" />
      <path d="M12 9.1c1-2.9 3.3-4.5 6.3-4.6" />
      <circle cx="12" cy="9.4" r="1.3" />
      <path d="M12.2 10.6c.3 4 .5 7.5.6 10.4" />
      <path d="M4.5 21h15" />
    </svg>
  );
}

export function IconBag(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5.8 8.5h12.4l.9 10.2a2 2 0 0 1-2 2.3H6.9a2 2 0 0 1-2-2.3L5.8 8.5Z" />
      <path d="M9 11V6.5a3 3 0 0 1 6 0V11" />
    </svg>
  );
}

export function IconMasks(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Two masks, and the whole point is that they disagree.
          This drew a pair of identical shields with dot eyes and then ONE
          wide arc slung under both of them — so the eyes read as a pair of
          sunglasses and the arc as the mouth beneath them, and the icon for
          «ثقافة» was a smiley face. Comedy and tragedy are not two of the
          same thing: each mask needs its own mouth, one up and one down,
          which is the entire reason the pair is legible at all.
          The vertical offset is the classic stagger, and it also puts the
          pair's centre back in the middle of the box — side by side and
          level, they sat in the top half. */}
      <path d="M3.3 3.6h8.2v7.6a4.1 4.1 0 0 1-8.2 0Z" />
      <path d={`${dot(5.6, 7)}${dot(9.2, 7)}`} />
      {/* Mouths a little wider and half again as deep as they were. At 16px
          the old 0.8-unit curve was half a pixel of bend — both mouths read as
          flat lines, which is the one thing that tells the masks apart. */}
      <path d="M5.4 12.2q2-2.3 4 0" />
      <path d="M12.5 8.4h8.2v7.6a4.1 4.1 0 0 1-8.2 0Z" />
      <path d={`${dot(14.8, 11.8)}${dot(18.4, 11.8)}`} />
      <path d="M14.6 15.6q2 2.3 4 0" />
    </svg>
  );
}

export function IconFerris(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Six spokes, not eight, and no hub ring. Eight spokes, a hub and a
          washed rim put four crossing strokes through a 2-unit hub, and at
          16px the wheel filled in to a black disc on a stand. Six keep a gap
          between every pair of spokes at that size, so it still reads as a
          wheel. The stand is legs and a ground line rather than a filled
          triangle, the same base the palm and the towers stand on. */}
      <circle cx="12" cy="9.8" r="6.3" />
      <path d="M5.7 9.8h12.6M8.85 4.34l6.3 10.92M15.15 4.34l-6.3 10.92" />
      <path d="M9 21 12 16.1l3 4.9M7.8 21h8.4" />
    </svg>
  );
}

export function IconStar(props: IconProps) {
  const { className = "size-5", ...rest } = props;
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden focusable={false} {...rest}>
      {/* Struck from the actual geometry — five points on a circle of radius
          9.4, valleys at 3.7 — rather than adjusted by hand. The old one had
          drifted 2.2 units to the left of centre, which is visible in a rating
          row where the same star repeats five times. */}
      <path d="M12 3.5 14.18 9.91 20.94 10 15.52 14.04 17.52 20.5 12 16.6 6.48 20.5 8.48 14.04 3.06 10 9.82 9.91Z" />
    </svg>
  );
}

export function IconClock(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m5 13 4 4L19 7" />
    </svg>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20.5 20.5-4-4" />
    </svg>
  );
}

/** Forward arrow: points left, the reading direction of this RTL site. */
export function IconGo(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 12h15" />
      <path d="m10.5 6-6 6 6 6" />
    </svg>
  );
}

/**
 * Send: a paper plane, pointing along the RTL reading direction.
 *
 * The fold line splits the wing from the body, which is what makes it read as
 * a plane and not a triangle.
 */
export function IconSend(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20.5 4.2 3.6 10.4a.6.6 0 0 0 0 1.1l6.7 2.3 2.3 6.7a.6.6 0 0 0 1.1 0Z" />
      <path d="m10.3 13.8 4.6-4.6" />
    </svg>
  );
}

/** Back arrow: points right, against the RTL reading direction. */
export function IconBack(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 12h15" />
      <path d="m13.5 6 6 6-6 6" />
    </svg>
  );
}

export function IconCompass(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path fill="currentColor" stroke="none" d="m15.8 8.2-2.5 5.1-5.1 2.5 2.5-5.1 5.1-2.5Z" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconMap(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m9 4-4.6 1.8a1 1 0 0 0-.65.94V19.3a.7.7 0 0 0 .96.65L9 18.3l6 1.9 4.6-1.8a1 1 0 0 0 .65-.94V5.4a.7.7 0 0 0-.96-.65L15 6.4 9 4Z" />
      <path d="M9 4v14.3M15 6.4v13.4" />
    </svg>
  );
}

export function IconSparkle(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Both stars shifted left so the pair is centred. The large one alone
          was centred, which put the pair 1.8 units to the right. */}
      <path
        d="M10.2 3.5c.6 3.6 2.2 5.2 5.8 5.8-3.6.6-5.2 2.2-5.8 5.8-.6-3.6-2.2-5.2-5.8-5.8 3.6-.6 5.2-2.2 5.8-5.8Z"
      />
      <path d="M16.7 15.5c.3 1.8 1.1 2.6 2.9 2.9-1.8.3-2.6 1.1-2.9 2.9-.3-1.8-1.1-2.6-2.9-2.9 1.8-.3 2.6-1.1 2.9-2.9Z" />
    </svg>
  );
}

export function IconCar(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Raised a unit to sit on the grid's centre line. The roof is an open
          path, so no stroke is drawn across the line where it meets the body. */}
      <path d="M5 11.4 6.8 6.4a2 2 0 0 1 1.9-1.3h6.6a2 2 0 0 1 1.9 1.3l1.8 5" />
      <path d="M4.5 11.4h15a1 1 0 0 1 1 1v3.4a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-3.4a1 1 0 0 1 1-1Z" />
      <path d={`${dot(7.3, 14.2)}${dot(16.7, 14.2)}`} />
      <path d="M6 16.8v2M18 16.8v2" />
    </svg>
  );
}

export function IconClose(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
    </svg>
  );
}

export function IconHome(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        d="M4.5 10.2 12 4l7.5 6.2V19a1 1 0 0 1-1 1h-4.6v-5.4H10V20H5.5a1 1 0 0 1-1-1v-8.8Z"
      />
    </svg>
  );
}

export function IconSpeaker(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        d="M10.7 4.9 6.6 8.2H4a1 1 0 0 0-1 1v5.6a1 1 0 0 0 1 1h2.6l4.1 3.3a.9.9 0 0 0 1.5-.7V5.6a.9.9 0 0 0-1.5-.7Z"
      />
      <path d="M15.5 9.6a3.6 3.6 0 0 1 0 4.8" />
      <path d="M18 7.2a7 7 0 0 1 0 9.6" />
    </svg>
  );
}

export function IconSpeakerOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        d="M10.7 4.9 6.6 8.2H4a1 1 0 0 0-1 1v5.6a1 1 0 0 0 1 1h2.6l4.1 3.3a.9.9 0 0 0 1.5-.7V5.6a.9.9 0 0 0-1.5-.7Z"
      />
      <path d="m15.6 9.7 4.6 4.6M20.2 9.7l-4.6 4.6" />
    </svg>
  );
}

/** The landmarks slideshow's stop button (LandmarksShow): two bars, drawn to
 *  the set's 17 units so it sits level with the heading beside it. They are
 *  outlined bars, not two lines: two single strokes put 56% less on the page
 *  than the set and read as a hairline beside «Play». */
export function IconPause(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="6" y="3.5" width="4" height="17" rx="1.2" />
      <rect x="14" y="3.5" width="4" height="17" rx="1.2" />
    </svg>
  );
}

/** …and its start button. Pointing right in an RTL page too: a play mark is
 *  a media convention, and every player in Arabic keeps it that way. */
export function IconPlay(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M7.5 4.6v14.8a.9.9 0 0 0 1.4.8l11-7.4a.9.9 0 0 0 0-1.6l-11-7.4a.9.9 0 0 0-1.4.8Z" />
    </svg>
  );
}

/** Send this to somebody. */
export const IconShare = /* @__PURE__ */ line(
  "M14.8 6.1a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM14.8 17.9a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM8.9 10.7l6.2-3.4M8.9 13.3l6.2 3.4"
);

/** Add a date to the calendar. The clock is for a time, not for a day. */
export const IconCalendar = /* @__PURE__ */ line(
  "M6.3 5.2h11.4a2.5 2.5 0 0 1 2.5 2.5v10.2a2.5 2.5 0 0 1-2.5 2.5h-11.4a2.5 2.5 0 0 1-2.5-2.5v-10.2a2.5 2.5 0 0 1 2.5-2.5ZM3.8 10.2h16.4M8.4 3.4v3.4M15.6 3.4v3.4M8.4 14h.01M12 14h.01M15.6 14h.01M8.4 17h.01M12 17h.01"
);

/** Copy to the clipboard. */
export const IconCopy = /* @__PURE__ */ line(
  "M11.1 8.7h7a2.4 2.4 0 0 1 2.4 2.4v7a2.4 2.4 0 0 1-2.4 2.4h-7a2.4 2.4 0 0 1-2.4-2.4v-7a2.4 2.4 0 0 1 2.4-2.4ZM15.3 8.7V5.9a2.4 2.4 0 0 0-2.4-2.4h-7a2.4 2.4 0 0 0-2.4 2.4v7a2.4 2.4 0 0 0 2.4 2.4h2.8"
);

/** Three sliders, for narrowing a list. */
export const IconFilter = /* @__PURE__ */ line(
  "M3.5 6h9.4M17.3 6h3.2M3.5 12h3.2M11.1 12h9.4M3.5 18h9.4M17.3 18h3.2M12.9 6a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0ZM6.7 12a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0ZM12.9 18a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0Z"
);

/** The microphone. */
export const IconMic = /* @__PURE__ */ line(
  "M12 3a3.1 3.1 0 0 1 3.1 3.1v5.2a3.1 3.1 0 0 1-3.1 3.1a3.1 3.1 0 0 1-3.1-3.1v-5.2a3.1 3.1 0 0 1 3.1-3.1ZM5.2 11.4a6.8 6.8 0 0 0 13.6 0M12 18.2V21M8.8 21h6.4"
);

/** The microphone, muted. The slash breaks the lines it crosses, so it still
 *  reads at 16px. */
export const IconMicOff = /* @__PURE__ */ line(
  "M15.1 10V6.1a3.1 3.1 0 0 0-5.9-1.4M8.9 8.9v2.4a3.1 3.1 0 0 0 4.7 2.6M5.2 11.4a6.8 6.8 0 0 0 11 5.3M18.8 11.4c0 1-.2 2-.6 2.8M12 18.2V21M8.8 21h6.4M4 4l16 16"
);

/** A menu. */
export const IconMenu = /* @__PURE__ */ line(
  "M4 6.3h16M4 12h16M4 17.7h16"
);

/** Opens outside wain. The arrow leaves by the top left, which is forward in
 *  Arabic, the way IconGo points left. */
export const IconOpen = /* @__PURE__ */ line(
  "M9.4 3.5H3.5v5.9M3.5 3.5l9.6 9.6M13 6.2h5.1a2.4 2.4 0 0 1 2.4 2.4v9.5a2.4 2.4 0 0 1-2.4 2.4H8.6a2.4 2.4 0 0 1-2.4-2.4V13"
);

/** More about this. */
export const IconInfo = /* @__PURE__ */ line(
  "M3.6 12a8.4 8.4 0 1 0 16.8 0a8.4 8.4 0 1 0-16.8 0ZM12 11.2v5M12 7.9h.01"
);

/** Change it. */
export const IconEdit = /* @__PURE__ */ line(
  "M3.9 20.1l1-4.4L15.8 4.8a2.1 2.1 0 0 1 3 0l.4.4a2.1 2.1 0 0 1 0 3L8.3 19.1l-4.4 1ZM13.8 6.8l3.4 3.4"
);

/** Delete it. */
export const IconTrash = /* @__PURE__ */ line(
  "M4.2 6.6h15.6M8.9 6.6V5.1a1.6 1.6 0 0 1 1.6-1.6h3a1.6 1.6 0 0 1 1.6 1.6v1.5M6 6.6l.8 11.9a2.1 2.1 0 0 0 2.1 2h6.2a2.1 2.1 0 0 0 2.1-2L18 6.6M10 10.6v5.8M14 10.6v5.8"
);

/** Add a photo. */
export const IconCamera = /* @__PURE__ */ line(
  "M3.5 9.2a2.1 2.1 0 0 1 2.1-2.1h2L9 4.9a1.6 1.6 0 0 1 1.3-.7h3.4a1.6 1.6 0 0 1 1.3.7l1.4 2.2h2a2.1 2.1 0 0 1 2.1 2.1v8.5a2.1 2.1 0 0 1-2.1 2.1H5.6a2.1 2.1 0 0 1-2.1-2.1V9.2ZM8.5 13.1a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0Z"
);

/** A number in the queue. */
export const IconTicket = /* @__PURE__ */ line(
  "M3.5 7.6a2.1 2.1 0 0 1 2.1-2.1h12.8a2.1 2.1 0 0 1 2.1 2.1v2a2.4 2.4 0 0 0 0 4.8v2a2.1 2.1 0 0 1-2.1 2.1H5.6a2.1 2.1 0 0 1-2.1-2.1v-2a2.4 2.4 0 0 0 0-4.8v-2ZM14.4 9v1.6M14.4 13.4V15"
);

/** The group a plan is sent to. */
export const IconPeople = /* @__PURE__ */ line(
  "M5.7 7.9a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0ZM3.2 19.6a6 6 0 0 1 12 0M15.3 4.7a3.5 3.5 0 0 1 0 6.4M17.7 14.2a6 6 0 0 1 3.1 5.4"
);

/** Try again. */
export const IconRetry = /* @__PURE__ */ line(
  "M20 12.8A8 8 0 1 1 18.9 8M19.4 3.7v4.5h-4.5"
);

/** One more. */
export const IconPlus = /* @__PURE__ */ line(
  "M12 5v14M5 12h14"
);

/** One less. */
export const IconMinus = /* @__PURE__ */ line(
  "M5 12h14"
);

/** Opens a section, or goes in. Points left, forward in Arabic. */
export const IconChevron = /* @__PURE__ */ line(
  "M15 5.8l-6.2 6.2 6.2 6.2"
);
