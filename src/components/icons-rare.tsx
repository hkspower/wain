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
import { HANDSET, INK, SEA, SUN, base, dot, line, type IconProps } from "@/components/icon-kit";

/** The phone app's sign for the season, until it takes IconCalendar as the place page
 *  did: most places that name a season name the cold one, and a sun says summer. */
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
          leaving a generic smiley with nothing girlish left in it. The third was a
          solid cap of hair on a round head, and somebody who did not know her name
          saw a boy in a cap. So her hair is parted at the side and hangs past her
          chin: one line all round it, and her face inside. */}
      <path d="M4 19.7v-7.6a8 8 0 0 1 16 0v7.6M4.7 13.6a7.4 6.7 0 0 0 14.6 0" />
      <path fill="currentColor" d="M4 11.9a8 8 0 0 1 16 0c-3-.2-5.3-1.5-6.6-3.7-1.9 2.3-5.2 3.6-9.4 3.7Z" />
      <path data-part="eyes" d={`${dot(9.5, 13.3)}${dot(14.5, 13.3)}`} />
      <path data-part="mouth" d="M10.1 16c.5.5 1.2.7 1.9.7s1.4-.2 1.9-.7" />
    </svg>
  );
}

export function IconInstagram(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* A square at the full 17 units looks a size up from a circle at 17. */}
      <rect x="3.9" y="3.9" width="16.2" height="16.2" rx="4.4" />
      <circle cx="12" cy="12" r="3.5" />
      {/* Drawn as a capped dot like every other dot in the set. As a stroked
          r=0.4 circle it inherited the set's stroke and rendered three times the
          size it claimed. */}
      <path d={dot(16.5, 7.5)} />
    </svg>
  );
}

/** A website. The heaviest outline there is, and it stays so: with a line fewer it
 *  is a ball. */
export const IconGlobe = /* @__PURE__ */ line(
  "M3.8 12a8.2 8.2 0 1 0 16.4 0a8.2 8.2 0 1 0-16.4 0ZM3.8 12h16.4M12 3.8c2.1 2.3 3.2 5 3.2 8.2s-1.1 5.9-3.2 8.2c-2.1-2.3-3.2-5-3.2-8.2s1.1-5.9 3.2-8.2Z"
);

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
  "M3.7 9.4a2 2 0 0 1 2-2h2l1.4-2.1a1.5 1.5 0 0 1 1.3-.7h3.2a1.5 1.5 0 0 1 1.3.7l1.4 2.1h2a2 2 0 0 1 2 2v7.9a2 2 0 0 1-2 2H5.7a2 2 0 0 1-2-2ZM8.9 13.1a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0-6.2 0Z"
);

/** Hang up. The handset lying down, drawn that way: the call sheet used to turn
 *  IconPhone by 135 degrees, which left the earpiece and mouthpiece uneven. Solid,
 *  as on every phone's red button; in outline it was a moustache. */
export const IconEndCall = /* @__PURE__ */ line(
  "M12 8.2c-3.5 0-6.5 1-8.3 2.9a1.7 1.7 0 0 0-.2 2l1.4 2.2a1.3 1.3 0 0 0 1.7.5l2.3-1.2a1.3 1.3 0 0 0 .7-1.2v-1.6a9.8 9.8 0 0 1 4.8 0v1.6c0 .5.3 1 .7 1.2l2.3 1.2a1.3 1.3 0 0 0 1.7-.5l1.4-2.2a1.7 1.7 0 0 0-.2-2C18.5 9.2 15.5 8.2 12 8.2Z",
  "solid"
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

/** The best of a place. It was drawn for «new», and what a stranger read in it was
 *  «featured»; «new» is IconSparkle (icons.tsx), which is what they read there. */
export function IconBest(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.2 5.3a3 3 0 0 1 5.6 0a3 3 0 0 1 3.9 3.9a3 3 0 0 1 0 5.6a3 3 0 0 1-3.9 3.9a3 3 0 0 1-5.6 0a3 3 0 0 1-3.9-3.9a3 3 0 0 1 0-5.6a3 3 0 0 1 3.9-3.9Z" />
      <path fill="currentColor" stroke="none" d="M12 8.2 13 10.9 15.8 11 13.6 12.8 14.4 15.5 12 13.9 9.6 15.5 10.4 12.8 8.2 11 11 10.9Z" />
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

/** «مسكّر»: the sign on the shop's door. The cross is as big as the board lets it
 *  be, and the string short: with a long one it was a picture on a nail. */
export const IconClosed = /* @__PURE__ */ line(
  "M5.5 8.6h13a2 2 0 0 1 2 2v7.9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-7.9a2 2 0 0 1 2-2ZM8.6 8.6 12 4.4l3.4 4.2M9.4 12l5.2 5.2M14.6 12l-5.2 5.2"
);

/** Coffee to take away, for a specialty café. The dallah is for the old kind
 *  (icons-category). */
export const IconCup = /* @__PURE__ */ line(
  "M4.8 7.3h14.4M6.5 7.3l.8-3.5h9.4l.8 3.5M6.2 7.3l1.3 11.5a2 2 0 0 0 2 1.7h5a2 2 0 0 0 2-1.7l1.3-11.5M6.8 12h10.4"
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

/** Say it again: a play mark, and the arrow that takes it back. IconRetry is for what
 *  failed. Two arrows in a loop were read as a swap. */
export function IconRepeat(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.4 8.1A8.5 8.5 0 1 1 3.5 12.2M3.7 3.8v4.5h4.5" />
      <path fill="currentColor" stroke="none" d="M9.6 8.7a.7.7 0 0 1 1.1-.6l5 3.5a.7.7 0 0 1 0 1.2l-5 3.5a.7.7 0 0 1-1.1-.6Z" />
    </svg>
  );
}

/** The call is waiting. */
export const IconHold = /* @__PURE__ */ line(`${HANDSET}M15 3.8v5.4M19.3 3.8v5.4`);

/** Puts a suggestion in the box. Up and to the start, which is the right. */
export const IconFill = /* @__PURE__ */ line(
  "M5.8 18.2 17.9 6.1M8.3 5.8h9.9v9.9"
);

/* ── what is true of a place, in two colours ─────────────────────────────────
   They stand in one row with its kind (icons-category), and beside that they were
   plain black lines: two sets in one row of pills. So each has one part filled, by
   the same rule: the outline turns with the chip, the fill does not, and what lies
   on a fill is black. Each is one plain shape, because the row is drawn at 16px. */

/** What it costs. By name still two coins, which is what it was: «two rings and an
 *  i» to somebody who had not been told. A tag is one shape and most of it is
 *  colour. */
export function IconCoins(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        style={SUN}
        d="M3.9 11.3V5.7a1.8 1.8 0 0 1 1.8-1.8h5.6a2.2 2.2 0 0 1 1.6.6l6.7 6.8a2.2 2.2 0 0 1 0 3.1l-5.2 5.2a2.2 2.2 0 0 1-3.1 0l-6.8-6.7a2.2 2.2 0 0 1-.6-1.6Z"
      />
      <path style={INK} d={dot(8.3, 8.3)} />
    </svg>
  );
}

/** «مكيّف»: the unit on the wall of every room here, and the cold under it. The air
 *  it blows, three wavy lines, was steam to somebody who had not been told; and the
 *  snow without the unit says snow. Its fill has a name of its own: on the red site a
 *  unit painted like the others was red, and red says heat. */
export function IconCool(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path style={{ fill: "var(--art-cool, var(--color-sea-400))" }} d="M5.5 3.4h13a2 2 0 0 1 2 2v3.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V5.4a2 2 0 0 1 2-2Z" />
      <path style={INK} d="M7.2 7.7h9.6" />
      <path d="M12 13.7v6.9M9 15.4l6 3.5M15 15.4l-6 3.5" />
    </svg>
  );
}

/** «برا»: under the sun. A tree was a garden, and beside the palm of a beach it was
 *  a second tree. */
export function IconOutdoors(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="4.7" style={SUN} />
      <path d="M12 3.2v.7M12 20.1v.7M3.2 12h.7M20.1 12h.7M5.8 5.8l.5.5M17.7 17.7l.5.5M18.2 5.8l-.5.5M6.3 17.7l-.5.5" />
    </svg>
  );
}

/** «داخلي وبرا»: a house, and the sun outside it. Half a sun with its rays, in black,
 *  was a hook and three crumbs. */
export function IconBoth(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="16.7" cy="7.4" r="4.9" style={SUN} stroke="none" />
      <path style={SEA} d="M3.2 13.3 9.5 7.9l6.3 5.4v6a1.4 1.4 0 0 1-1.4 1.4H4.6a1.4 1.4 0 0 1-1.4-1.4Z" />
      <path d="M9.5 20.7v-3.6" />
    </svg>
  );
}

/** «للعيال»: a small child, by the ears and the one curl. */
export function IconKids(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path style={SUN} d="M12 4.5a6.7 6.7 0 0 0-6.6 5.5 2.3 2.3 0 0 0 0 4.5 6.7 6.7 0 0 0 13.2 0 2.3 2.3 0 0 0 0-4.5A6.7 6.7 0 0 0 12 4.5Z" />
      <path d="M12 4.5c-1.6 1.2-1 3.3.8 3" />
      <path style={INK} d={`${dot(9.6, 11.8)}${dot(14.4, 11.8)}M9.7 15c.6.8 1.4 1.1 2.3 1.1s1.7-.3 2.3-1.1`} />
    </svg>
  );
}

/** شيشة: the bowl on its tray, the stem, the vase of water, and the hose hung up on
 *  its right. The tray is up under the bowl, where it is: half way down the stem it
 *  was a pair of arms, and the whole a man beside a wheelchair. The bowl is solid,
 *  being too small to hold a white middle. */
export function IconShisha(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path fill="currentColor" d="M6.9 2.9h4.2l-.6 2.2H7.5Z" />
      <path style={SEA} d="M7.4 12.4c0 2.6-2.9 3.4-2.9 6a2.3 2.3 0 0 0 2.3 2.3h4.4a2.3 2.3 0 0 0 2.3-2.3c0-2.6-2.9-3.4-2.9-6Z" />
      <path d="M5.6 6.9h6.8M9 7v5M12.4 14.6c.3-1.7 1.2-2.6 2.4-2.6 3.4 0 1.6 6.2 4 6.2 1.2 0 1.8-1 1.8-2.5V9" />
    </svg>
  );
}

/** A car park: the road sign's P, on the road sign's blue. */
export function IconParking(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.7" y="3.7" width="16.6" height="16.6" rx="3.2" style={SEA} />
      <path style={INK} d="M9.9 16.5V7.7h2.9a2.8 2.8 0 0 1 0 5.6H9.9" />
    </svg>
  );
}
