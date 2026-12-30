/**
 * Wain icon system: the outline set.
 *
 * Every icon is drawn on a 24px grid with 2px rounded strokes and no fill, so
 * the whole set reads as one family and stays crisp at any rendering scale. It
 * was 1.5 until 23 December: beside the new logo's heavy letters the set looked
 * like somebody else's.
 *
 * Three files stand beside this one, and scripts/audit-icons.mjs measures them
 * all: icons-rare.tsx (what one or two pages draw), icons-category.tsx (the kinds
 * of place, in two colours) and icons-tabs.tsx (the tab you are on, solid). This
 * one is downloaded whole by every page, so an icon belongs here only if many
 * pages draw it.
 *
 * ## Outline only, since 2 October
 *
 * The set used to carry a duotone wash — a second fill at 15% under each
 * outline. It went on request («use updated icons»): a clean outline, the
 * weight of the stroke and nothing under it. Some marks are solid on purpose:
 * IconStar and IconPinSolid, because a rating and a selected pin are read by
 * their fill, and since 23 December what a player and a phone draw solid (stop,
 * start, hang up): hollow, somebody who did not know the names read two doors and
 * a moustache. A few accents (the compass needle, the target's centre, the
 * sparkle's small stars) are solid because they are a point, not a shape: a shape
 * under 5 units across closes up inside a 2-unit line.
 *
 * ## Sizes
 *
 * Most glyphs are drawn to about 17 of the 24 units and centred on the grid,
 * so a row of them looks level. Linear marks — arrows, the tick, the cross —
 * are deliberately shorter: a horizontal arrow drawn to full height would tower
 * over the label beside it. scripts/audit-icons.mjs measures this and knows
 * which is which.
 */
import { HANDSET, WAVES, base, line, type IconProps } from "@/components/icon-kit";

export const IconPhone = /* @__PURE__ */ line(HANDSET);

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
      <path d={HANDSET} />
      <path data-part="waves" d={WAVES} />
    </svg>
  );
}

/** A typed chat — سالم's tab, and every way to write instead of call. */
export const IconChat = /* @__PURE__ */ line(
  "M6 4.2h12a2.5 2.5 0 0 1 2.5 2.5v6.9a2.5 2.5 0 0 1-2.5 2.5h-5.6l-4.6 3.8v-3.8H6a2.5 2.5 0 0 1-2.5-2.5V6.7A2.5 2.5 0 0 1 6 4.2ZM8.4 10.1h.01M12 10.1h.01M15.6 10.1h.01"
);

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

/** Orders. The category «تسوّق» has two bags of its own (icons-category). */
export const IconBag = /* @__PURE__ */ line(
  "M5.8 8.5h12.4l.9 10.2a2 2 0 0 1-2 2.3H6.9a2 2 0 0 1-2-2.3L5.8 8.5ZM9 11V6.5a3 3 0 0 1 6 0V11"
);

/** Struck from the actual geometry — five points on a circle of radius 8.2 round
 *  12, 12.8, valleys at 3.4 — rather than adjusted by hand: an old one had drifted
 *  2.2 units to the left. The set's own line round it makes the points as round as
 *  everything beside it; bare, they were five razors on a card of soft corners. */
export const IconStar = /* @__PURE__ */ line(
  "M12 4.6 14 10.05 19.8 10.27 15.23 13.85 16.82 19.43 12 16.2 7.18 19.43 8.77 13.85 4.2 10.27 10 10.05Z",
  "solid"
);

export const IconClock = /* @__PURE__ */ line(
  "M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0ZM12 7.5V12l3 2"
);

export const IconCheck = /* @__PURE__ */ line(
  "m5 13 4 4L19 7"
);

export const IconSearch = /* @__PURE__ */ line(
  "M3.5 10.8a7.3 7.3 0 1 0 14.6 0a7.3 7.3 0 1 0-14.6 0ZM20.5 20.5l-4.5-4.5"
);

/** Forward arrow: points left, the reading direction of this RTL site. */
export const IconGo = /* @__PURE__ */ line(
  "M4.5 12h15M10.5 6l-6 6 6 6"
);

/**
 * Send: a paper plane, pointing along the RTL reading direction.
 *
 * The fold line splits the wing from the body, which is what makes it read as
 * a plane and not a triangle.
 */
export const IconSend = /* @__PURE__ */ line(
  "M20.3 3.7 3.9 9.5a.7.7 0 0 0 0 1.3l6.5 2.8 2.8 6.5a.7.7 0 0 0 1.3 0ZM10.4 13.6l4.3-4.3"
);

/** Back arrow: points right, against the RTL reading direction. */
export const IconBack = /* @__PURE__ */ line(
  "M4.5 12h15M13.5 6l6 6-6 6"
);

export function IconCompass(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path fill="currentColor" stroke="none" d="m15.8 8.2-2.5 5.1-5.1 2.5 2.5-5.1 5.1-2.5Z" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** The folds stop short of the edges. Run through, the map was four uprights side by
 *  side, and the darkest of the grey tabs. */
export const IconMap = /* @__PURE__ */ line(
  "M9 4 4.4 5.8a1 1 0 0 0-.65.94V19.3a.7.7 0 0 0 .96.65L9 18.3l6 1.9 4.6-1.8a1 1 0 0 0 .65-.94V5.4a.7.7 0 0 0-.96-.65L15 6.4 9 4ZM9 7.4v7.6M15 9.6v7.2"
);

/**
 * New. What is best about a place is IconBest (icons-rare): shown this one without
 * a word beside it, a stranger said «new» and «AI», never «the best of it».
 *
 * The small two are solid. Outlined they were blobs with a pinhole at every size
 * the site draws, and one alone left the whole a third lighter than the set.
 */
export function IconSparkle(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10.4 4.7c.8 4.3 2.5 6 6.8 6.8-4.3.8-6 2.5-6.8 6.8-.8-4.3-2.5-6-6.8-6.8 4.3-.8 6-2.5 6.8-6.8Z" />
      <path
        fill="currentColor"
        stroke="none"
        d="M18.6 2.3c.4 2.2 1.1 2.9 3.3 3.3-2.2.4-2.9 1.1-3.3 3.3-.4-2.2-1.1-2.9-3.3-3.3 2.2-.4 2.9-1.1 3.3-3.3ZM18.6 14.6c.4 2.2 1.1 2.9 3.3 3.3-2.2.4-2.9 1.1-3.3 3.3-.4-2.2-1.1-2.9-3.3-3.3 2.2-.4 2.9-1.1 3.3-3.3Z"
      />
    </svg>
  );
}

/** Raised a unit to sit on the grid's centre line. The roof is an open path, so no
 *  stroke is drawn across the line where it meets the body. */
export const IconCar = /* @__PURE__ */ line(
  "M5 11.4 6.8 6.4a2 2 0 0 1 1.9-1.3h6.6a2 2 0 0 1 1.9 1.3l1.8 5M4.5 11.4h15a1 1 0 0 1 1 1v3.4a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-3.4a1 1 0 0 1 1-1ZM7.3 14.2h.01M16.7 14.2h.01M6 16.8v2M18 16.8v2"
);

export const IconClose = /* @__PURE__ */ line(
  "m6.5 6.5 11 11M17.5 6.5l-11 11"
);

/** An arch for a door, as they are here. A square one 1.9 units wide was a slit. */
export const IconHome = /* @__PURE__ */ line(
  "M3.7 10.3 12 3.5l8.3 6.8v8.2a2 2 0 0 1-2 2H5.7a2 2 0 0 1-2-2ZM9.5 20.5v-4.2a2.5 2.5 0 0 1 5 0v4.2"
);

const CONE = "M10.7 4.9 6.6 8.2H4a1 1 0 0 0-1 1v5.6a1 1 0 0 0 1 1h2.6l4.1 3.3a.9.9 0 0 0 1.5-.7V5.6a.9.9 0 0 0-1.5-.7Z";

export const IconSpeaker = /* @__PURE__ */ line(
  `${CONE}M15.5 9.6a3.6 3.6 0 0 1 0 4.8M18 7.2a7 7 0 0 1 0 9.6`
);

export const IconSpeakerOff = /* @__PURE__ */ line(
  `${CONE}M15.6 9.7l4.6 4.6M20.2 9.7l-4.6 4.6`
);

/** The landmarks slideshow's stop button (LandmarksShow). Two bars as wide as they
 *  are on every player, 4.4 units: two single strokes were a hairline beside
 *  «Play», and two outlined bars were a pair of doors. */
export const IconPause = /* @__PURE__ */ line("M7.2 5h2.4v14H7.2ZM14.4 5h2.4v14h-2.4Z", "solid");

/** …and its start button. Pointing right in an RTL page too: a play mark is
 *  a media convention, and every player in Arabic keeps it that way. */
export const IconPlay = /* @__PURE__ */ line("M7.9 5.2v13.6L18.3 12Z", "solid");

/** Send this to somebody. */
export const IconShare = /* @__PURE__ */ line(
  "M14.8 6.1a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM14.8 17.9a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM8.9 10.7l6.2-3.4M8.9 13.3l6.2 3.4"
);

/** A day, or the part of the year a place is at its best. The clock is for a time.
 *  One row of days: with two it was a third heavier than the clock over it. */
export const IconCalendar = /* @__PURE__ */ line(
  "M6.8 5.4h10.4a2.5 2.5 0 0 1 2.5 2.5v9.7a2.5 2.5 0 0 1-2.5 2.5H6.8a2.5 2.5 0 0 1-2.5-2.5V7.9a2.5 2.5 0 0 1 2.5-2.5ZM4.3 10.2h15.4M8.5 3.7v2.6M15.5 3.7v2.6M8.6 15.2h.01M12 15.2h.01M15.4 15.2h.01"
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

/** The microphone, muted. The slash breaks the lines it crosses, and the foot of
 *  the microphone is left out: between the slash and the stand it was a knot. */
export const IconMicOff = /* @__PURE__ */ line(
  "M15.1 10V6.1a3.1 3.1 0 0 0-5.9-1.4M5.2 11.4a6.8 6.8 0 0 0 11 5.3M18.8 11.4c0 1-.2 2-.6 2.8M12 18.2V21M8.8 21h6.4M4 4l16 16"
);

/** A menu. */
export const IconMenu = /* @__PURE__ */ line(
  "M4 6.3h16M4 12h16M4 17.7h16"
);

/** Opens outside wain. The arrow leaves by the top left, which is forward in
 *  Arabic, the way IconGo points left. The box stops 2 units short of it on both
 *  sides, or at 16px the two are one knot. */
export const IconOpen = /* @__PURE__ */ line(
  "M10 3.7H3.7V10M4 4l8 8M13.5 6.5h4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3v-4"
);

/** More about this. */
export const IconInfo = /* @__PURE__ */ line(
  "M3.6 12a8.4 8.4 0 1 0 16.8 0a8.4 8.4 0 1 0-16.8 0ZM12 11.2v5M12 7.9h.01"
);

/** Change it. The line it writes is there for the weight as much as the meaning. */
export const IconEdit = /* @__PURE__ */ line(
  "M3.9 20.2l1-4.4L15.6 5.1a2.1 2.1 0 0 1 3 0l.3.3a2.1 2.1 0 0 1 0 3L8.3 19.2l-4.4 1ZM13.7 7l3.3 3.3M13.5 20.2h7"
);

/** Delete it. */
export const IconTrash = /* @__PURE__ */ line(
  "M4.2 6.6h15.6M8.9 6.6V5.1a1.6 1.6 0 0 1 1.6-1.6h3a1.6 1.6 0 0 1 1.6 1.6v1.5M6 6.6l.8 11.9a2.1 2.1 0 0 0 2.1 2h6.2a2.1 2.1 0 0 0 2.1-2L18 6.6M10 10.6v5.8M14 10.6v5.8"
);

/** A number in the queue. Three dots for the tear, where two short lines read as
 *  a battery's end. */
export const IconTicket = /* @__PURE__ */ line(
  "M3.5 7.6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v2a2.4 2.4 0 0 0 0 4.8v2a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-2a2.4 2.4 0 0 0 0-4.8ZM14 9h.01M14 12h.01M14 15h.01"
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
