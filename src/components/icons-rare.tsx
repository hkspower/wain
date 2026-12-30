/**
 * The icons that only one or two pages draw. The rest of the set is icons.tsx;
 * the scripts that measure and export it read both through icons-all.ts.
 *
 * Apart because icons.tsx is downloaded whole by every page that draws any icon
 * of it. Six new ones put /callcenter/ 402 bytes over its budget on 22 December,
 * on a page already paying for شوق's face and the coins without drawing them.
 *
 * **Nothing app/page.tsx, the layout or error.tsx draws may live here.** Those
 * load with every page, so one such icon brings this whole file with it: the
 * first try had the home page's car in it and every page grew by 1.4K. The
 * one-screen app may draw from here, since WainApp is fetched on its own.
 */
import { HANDSET, base, dot, line, type IconProps } from "@/components/icon-kit";

export function IconSun(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Rays pulled in to the set's 17 units. They used to reach 2.6 to 21.4,
          nearly the full grid, which made the sun a third heavier than
          everything it sat beside. Core and rays are struck from one pair of
          radii — 4.3 for the disc, 6.2 to 8.5 for the rays — so the cardinals
          and the diagonals end on the same circle. */}
      <circle cx="12" cy="12" r="4.3" />
      <path d="M12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4l1.6 1.6M18 6l-1.6 1.6M7.6 16.4 6 18" />
    </svg>
  );
}

/**
 * شوق — the guide behind the call button, as a face.
 *
 * She was five vertical bars: a voice-wave mark, drawn ad-hoc inside
 * WainAi.tsx, which is a picture of *audio* rather than of the person the
 * whole feature is written around. She is «صوت كويتي شبابي — بنت», she
 * introduces herself by name, and the button beside her says «اضغط عشان تكلّم
 * شوق» — so the mark should be someone to talk to.
 *
 * Living here rather than in WainAi means audit:icons measures her like every
 * other glyph: same 24-unit grid, same stroke, same optical size. As a
 * local component she was the one mark on the site nothing checked.
 *
 * The parts are separately addressable — `data-part` on the eyes and the mouth
 * — so the animation in globals.css can blink and speak without this file
 * knowing anything about when.
 */
export function IconShouq(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Drawn against the sizes it is actually used at — 20px in the launcher,
          24px in the call sheet. Two earlier attempts died there: a full hair
          dome with side panels turned to mush below 40px and read as
          headphones, and a thin fringe arc over a plain circle simply vanished,
          leaving a generic smiley with nothing girlish left in it. A solid hair
          mass over an open face survives the shrink, because it is a contrast
          of areas rather than a line. */}
      <path d="M12 4.4a7.6 7.6 0 1 1 0 15.2 7.6 7.6 0 0 1 0-15.2Z" />
      {/* Filled. It lost its fill with the set's wash on 2 October and was an
          outline since: a white sliver between her hair and her head. */}
      <path
        fill="currentColor"
        d="M4.6 12.4a7.6 7.6 0 0 1 14.8 0c-.9-1.4-1.9-2.1-3.2-2.5-1.4-.4-2-1.6-4.4-1.6-3.6 0-6.2 1.7-7.2 4.1Z"
      />
      <path data-part="eyes" d={`${dot(9.6, 13)}${dot(14.4, 13)}`} />
      {/* The smile is the whole point, so it is the widest mark on the face. */}
      <path data-part="mouth" d="M9.3 15.9c.7.8 1.7 1.2 2.7 1.2s2-.4 2.7-1.2" />
    </svg>
  );
}

export function IconInstagram(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <circle cx="12" cy="12" r="3.6" />
      {/* Drawn as a capped dot like every other dot in the set. As a stroked
          r=0.4 circle it inherited the set's stroke and rendered three times the
          size it claimed. */}
      <path d={dot(16.8, 7.2)} />
    </svg>
  );
}

export function IconGlobe(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.2 3.6 5 3.6 8.5s-1.2 6.3-3.6 8.5c-2.4-2.2-3.6-5-3.6-8.5s1.2-6.3 3.6-8.5Z" />
    </svg>
  );
}

/** Crosshair target for "use my location". */
export function IconLocate(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* The dot is the visitor, so it is the size of one: 1.4 was a pinprick
          and the rest of it a gun sight. The arms end where the set does. */}
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    </svg>
  );
}

/** Directions to a place: the road sign every map app uses for it. */
export function IconRoute(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13.4 4.1l6.5 6.5a2 2 0 0 1 0 2.8l-6.5 6.5a2 2 0 0 1-2.8 0l-6.5-6.5a2 2 0 0 1 0-2.8l6.5-6.5a2 2 0 0 1 2.8 0Z" />
      <path d="M9 14.8v-2.3a1.6 1.6 0 0 1 1.6-1.6h4.6M13.2 8.6l2.3 2.3-2.3 2.3" />
    </svg>
  );
}

/**
 * Money, and how dear a place is: two coins, the front one marked «١». This was a
 * stack drawn side-on — an ellipse over two banded walls — which is exactly the
 * shape every other icon set uses for a DATABASE; then two plain rings, which are
 * two plain rings. The back coin is only the arc left showing behind the front one:
 * its ends are where the two circles meet, so no stroke crosses the front coin.
 */
export const IconCoins = /* @__PURE__ */ line(
  "M9.1 8.1a5.9 5.9 0 1 1 6.7 6.9M3.5 14.1a6 6 0 1 0 12 0a6 6 0 1 0-12 0ZM9.5 11.8v4.6"
);

/** A chat bubble with a handset in it: the thread opens in WhatsApp. The handset is
 *  solid, as WhatsApp's own is; outlined it had no room inside and was a knot. */
export function IconWhatsApp(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.6 20.4l1.3-4.5a8.4 8.4 0 1 1 3.3 3.5Z" />
      <path
        fill="currentColor"
        stroke="none"
        d="M8.9 7.6c.4-.5 1.1-.4 1.4.1l.8 1.5c.2.4.1.8-.1 1.1l-.6.7c.6 1.2 1.4 2 2.6 2.6l.7-.6c.3-.2.7-.3 1.1-.1l1.5.8c.5.3.6 1 .1 1.4-.7.8-1.6 1.2-2.6 1-2.9-.5-5.4-3-5.9-5.9-.2-1 .2-1.9 1-2.6Z"
      />
    </svg>
  );
}

/** Add a photo. */
export const IconCamera = /* @__PURE__ */ line(
  "M3.5 9.2a2.1 2.1 0 0 1 2.1-2.1h2L9 4.9a1.6 1.6 0 0 1 1.3-.7h3.4a1.6 1.6 0 0 1 1.3.7l1.4 2.2h2a2.1 2.1 0 0 1 2.1 2.1v8.5a2.1 2.1 0 0 1-2.1 2.1H5.6a2.1 2.1 0 0 1-2.1-2.1V9.2ZM8.5 13.1a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0Z"
);

/** Hang up. The handset lying down, drawn that way: the call sheet used to turn
 *  IconPhone by 135 degrees, which left the earpiece and mouthpiece uneven. */
export const IconEndCall = /* @__PURE__ */ line(
  "M12 8.2c-3.5 0-6.5 1-8.3 2.9a1.7 1.7 0 0 0-.2 2l1.4 2.2a1.3 1.3 0 0 0 1.7.5l2.3-1.2a1.3 1.3 0 0 0 .7-1.2v-1.6a9.8 9.8 0 0 1 4.8 0v1.6c0 .5.3 1 .7 1.2l2.3 1.2a1.3 1.3 0 0 0 1.7-.5l1.4-2.2a1.7 1.7 0 0 0-.2-2C18.5 9.2 15.5 8.2 12 8.2Z"
);

/* ── what the app had no sign for, 23 December («create icons») ───────────────
   In the order they are met: finding a place, what is true of it, the call. */

/** Asked before. The hand of the clock runs back; it is not mirrored for Arabic,
 *  because a clock is not. */
export const IconRecent = /* @__PURE__ */ line(
  "M4.4 8.1A8.5 8.5 0 1 1 3.5 12.2M3.7 3.8v4.5h4.5M12 7.6V12l3 2"
);

/** What everybody is going to now. A flame; a rising line reads as a bank's. */
export const IconTrend = /* @__PURE__ */ line(
  "M12.3 3.3c.6 3.2 5.9 5 5.9 10.7a6.2 6.2 0 0 1-12.4 0c0-2 .8-3.4 1.9-4.5.4 1.2 1.1 1.9 2 2.2-.5-3.2.5-6.5 2.6-8.4ZM12 20.2a2.7 2.7 0 0 0 2.7-2.7c0-1.5-1.3-2.2-2.7-4-1.4 1.8-2.7 2.5-2.7 4a2.7 2.7 0 0 0 2.7 2.7Z"
);

/** New: the seal a shop sticks on what came in this week. */
export function IconNew(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.1 5a3.1 3.1 0 0 1 5.8 0a3.1 3.1 0 0 1 4.1 4.1a3.1 3.1 0 0 1 0 5.8a3.1 3.1 0 0 1-4.1 4.1a3.1 3.1 0 0 1-5.8 0a3.1 3.1 0 0 1-4.1-4.1a3.1 3.1 0 0 1 0-5.8a3.1 3.1 0 0 1 4.1-4.1Z" />
      <path fill="currentColor" stroke="none" d="M12 7.6c.5 2.7 1.7 3.9 4.4 4.4-2.7.5-3.9 1.7-4.4 4.4-.5-2.7-1.7-3.9-4.4-4.4 2.7-.5 3.9-1.7 4.4-4.4Z" />
    </svg>
  );
}

/** Near: a pin and the ground around it. IconLocate is the visitor; this is how
 *  far a place is from them. */
export function IconNear(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3a5 5 0 0 0-5 5c0 3.6 5 8.2 5 8.2S17 11.6 17 8a5 5 0 0 0-5-5ZM6.8 15.7c-2 .6-3.3 1.4-3.3 2.4 0 1.7 3.8 2.7 8.5 2.7s8.5-1 8.5-2.7c0-1-1.3-1.8-3.3-2.4" />
      <circle cx="12" cy="8" r="1.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** «مكيّف»: the unit on the wall of every room here, blowing. A snowflake says
 *  snow. */
export const IconCool = /* @__PURE__ */ line(
  "M5.5 3.8h13a2 2 0 0 1 2 2V10a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V5.8a2 2 0 0 1 2-2ZM7.5 8.8h6M17 7.3h.01M7.9 15.5c0 1.3-1.3 1.3-1.3 2.6s1.3 1.3 1.3 2.5M12.65 15.5c0 1.3-1.3 1.3-1.3 2.6s1.3 1.3 1.3 2.5M17.4 15.5c0 1.3-1.3 1.3-1.3 2.6s1.3 1.3 1.3 2.5"
);

/** «برا»: a tree with shade under it. The palm is a category (icons-category). */
export const IconOutdoors = /* @__PURE__ */ line(
  "M12 20.7v-8M12 15.8l2.5-2.3M9 16h-.5a4.5 4.5 0 0 1-2.2-8.4 5.8 5.8 0 0 1 11.4 0A4.5 4.5 0 0 1 15.5 16H15M8 20.7h8"
);

/** «داخلي وبرا»: a roof, and the sun beside it. */
export const IconBoth = /* @__PURE__ */ line(
  "M3 14.3 8.8 9.3l5.8 5v5.4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM8.8 20.7v-3.5M12.3 7.1a3.4 3.4 0 1 1 5.2 3.7M15.2 2h.01M19.7 3.7h.01M21.3 8.2h.01"
);

/** «للعيال»: a small child, by the ears and the one curl. */
export const IconKids = /* @__PURE__ */ line(
  "M12 4.5a6.7 6.7 0 0 0-6.6 5.5 2.3 2.3 0 0 0 0 4.5 6.7 6.7 0 0 0 13.2 0 2.3 2.3 0 0 0 0-4.5A6.7 6.7 0 0 0 12 4.5ZM12 4.5c-1.6 1.2-1 3.3.8 3M9.6 11.8h.01M14.4 11.8h.01M9.7 15c.6.8 1.4 1.1 2.3 1.1s1.7-.3 2.3-1.1"
);

/** شيشة: the bowl, the plate under it, the vase, and the hose hung up on its right.
 *  With a round vase the hose made it a wheelchair, so the vase has a waist; the
 *  bowl is solid, being too small to hold a white middle. */
export function IconShisha(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path fill="currentColor" d="M6.7 3.3h4.6l-.8 2.6H7.5Z" />
      <path d="M9 6v5.6M5.4 9.2h7.2M7.4 12.4c0 2.6-2.9 3.4-2.9 6a2.3 2.3 0 0 0 2.3 2.3h4.4a2.3 2.3 0 0 0 2.3-2.3c0-2.6-2.9-3.4-2.9-6ZM12.4 14.6c.3-1.7 1.2-2.6 2.4-2.6 3.4 0 1.6 6.2 4 6.2 1.2 0 1.8-1 1.8-2.5V6.3" />
    </svg>
  );
}

/** A car park: the road sign's P. */
export const IconParking = /* @__PURE__ */ line(
  "M6.5 3.5h11a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3ZM9.7 16.8V7.5h3.1a2.9 2.9 0 0 1 0 5.8H9.7"
);

/** «مسكّر»: the sign on the shop's door. */
export const IconClosed = /* @__PURE__ */ line(
  "M5.5 10h13a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V12a2 2 0 0 1 2-2ZM7 10l5-6 5 6M10.2 13.5l3.6 3.6M13.8 13.5l-3.6 3.6"
);

/** Coffee to take away, for a specialty café. The dallah is for the old kind
 *  (icons-category). */
export const IconCup = /* @__PURE__ */ line(
  "M5.3 7.3h13.4M7 7.3l.7-3.5h8.6l.7 3.5M6.7 7.3l1.2 11.5a2 2 0 0 0 2 1.7h4.2a2 2 0 0 0 2-1.7l1.2-11.5M7.3 12h9.4"
);

/** The keys of a call. Dots half as wide again as the set's: ten of its own are
 *  dust. */
export function IconKeypad(props: IconProps) {
  return (
    <svg {...base(props)} strokeWidth={3}>
      <path d="M5.5 4.2h.01M12 4.2h.01M18.5 4.2h.01M5.5 9.4h.01M12 9.4h.01M18.5 9.4h.01M5.5 14.6h.01M12 14.6h.01M18.5 14.6h.01M12 19.8h.01" />
    </svg>
  );
}

/** The call centre. */
export const IconHeadset = /* @__PURE__ */ line(
  "M4 15.5V12a8 8 0 0 1 16 0v5.5a3.3 3.3 0 0 1-3.3 3.3H13M4 13.5h2a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-.5A1.5 1.5 0 0 1 4 17.5ZM20 13.5h-2a1 1 0 0 0-1 1V18a1 1 0 0 0 1 1h1.5"
);

/** Hands the call to somebody else. The handset is turned to face the other way
 *  from IconPhone, so the arrow leaves it to the left: onward, in Arabic. Beside the
 *  usual one, an arrow to the left is a call coming in. */
export const IconTransfer = /* @__PURE__ */ line(
  "M19 4h-4l-1.8 4.2 2.2 1.9a12.5 12.5 0 0 1-5.3 5.3l-1.9-2.2L4 15v4a1.5 1.5 0 0 0 1.6 1.5C13.6 20 20 13.6 20.5 5.6A1.5 1.5 0 0 0 19 4ZM10 6.5H3.5M6.3 3.7 3.5 6.5l2.8 2.8"
);

/** Say it again. IconRetry is for what failed. */
export const IconRepeat = /* @__PURE__ */ line(
  "M7 3.5 3.7 6.8 7 10.1M3.7 6.8h12.8a4 4 0 0 1 4 4v.7M17 20.5l3.3-3.3-3.3-3.3M20.3 17.2H7.5a4 4 0 0 1-4-4v-.7"
);

/** The call is waiting. */
export const IconHold = /* @__PURE__ */ line(`${HANDSET}M15 3.8v5.4M19.3 3.8v5.4`);

/** Puts a suggestion in the box. Up and to the start, which is the right. */
export const IconFill = /* @__PURE__ */ line(
  "M5.8 18.2 17.9 6.1M8.3 5.8h9.9v9.9"
);
