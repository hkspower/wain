/**
 * The icons that only one or two pages draw. The rest of the set is icons.tsx;
 * the scripts that measure and export it read both through icons-all.ts.
 *
 * Apart because icons.tsx is downloaded whole by every page that draws any icon
 * of it. Six new ones put /callcenter/ 402 bytes over its budget on 22 December,
 * on a page already paying for شوق's face and the coins without drawing them.
 *
 * **Nothing the home page, the layout or error.tsx draws may live here.** Those
 * load with every page, so one such icon brings this whole file with it: the
 * first try had the home page's car in it and every page grew by 1.4K.
 */
import { base, dot, line, type IconProps } from "@/components/icon-kit";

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
      <path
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
      {/* Was the largest box in the set at 19 units, purely because the four
          arms reached further than anything else does. */}
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <path d="M12 3.5v2.5M12 18v2.5M3.5 12h2.5M18 12h2.5" />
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

export function IconCoins(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* Two coins, one in front of the other. This was a stack drawn side-on
          — an ellipse over two banded walls — which is exactly the shape every
          other icon set uses for a DATABASE, and at 16px beside «مستوى
          الأسعار» that is what it read as. The back coin is only the arc left showing
          behind the front one: its ends are where the two circles meet, so no
          stroke crosses the front coin. */}
      <path d="M8.88 8.14A5.9 5.9 0 1 1 15.32 15.46" />
      <circle cx="9.6" cy="14" r="5.9" />
    </svg>
  );
}

/** A chat bubble with a handset in it: the thread opens in WhatsApp. */
export const IconWhatsApp = /* @__PURE__ */ line(
  "M3.6 20.4l1.3-4.5a8.4 8.4 0 1 1 3.3 3.5l-4.6 1ZM9.1 8.1h1.3l.8 1.9-.9.9a5 5 0 0 0 2.5 2.5l.9-.9 1.9.8v1.3a1 1 0 0 1-1 1C11 15.4 8.3 12.7 8.1 9.1a1 1 0 0 1 1-1Z"
);

/** Hang up. The handset lying down, drawn that way: the call sheet used to turn
 *  IconPhone by 135 degrees, which left the earpiece and mouthpiece uneven. */
export const IconEndCall = /* @__PURE__ */ line(
  "M12 8.2c-3.5 0-6.5 1-8.3 2.9a1.7 1.7 0 0 0-.2 2l1.4 2.2a1.3 1.3 0 0 0 1.7.5l2.3-1.2a1.3 1.3 0 0 0 .7-1.2v-1.6a9.8 9.8 0 0 1 4.8 0v1.6c0 .5.3 1 .7 1.2l2.3 1.2a1.3 1.3 0 0 0 1.7-.5l1.4-2.2a1.7 1.7 0 0 0-.2-2C18.5 9.2 15.5 8.2 12 8.2Z"
);
