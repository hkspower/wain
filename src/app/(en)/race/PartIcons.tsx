/**
 * One icon for each shelf of the mod shop, on the same 24-unit grid and in
 * the same single weight as Icons.tsx. They do two jobs: they are the shop's
 * category rail, and they stand in for a part whose picture is not there yet.
 */

import type { ReactNode } from "react";

const DRAW: Record<string, ReactNode> = {
  all: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  engine: <path d="M4 10v7h2.5l2 2H16l1.5-2H20v-6h-2.5L16 8.5H8.5L7 10zM9 8.5V6h6v2.5M10.5 4h3M2 12v3M22 12.5v3" />,
  aspiration: <><circle cx="11" cy="13" r="7" /><circle cx="11" cy="13" r="1.8" /><path d="M11 11.2C11 9 12.4 8 14 8M12.6 14c1.9 1 2 2.7 1.3 4.2M9.4 14C7.6 15 6 14.4 5 13.2M11 6h9v4h-3" /></>,
  cooler: <path d="M5 7h14v10H5zM8.5 7v10M12 7v10M15.5 7v10M5 12h14M2 9h3M2 9v3M19 15h3M22 15v-3" />,
  intake: <path d="M4 8h6l3 2v4l-3 2H4zM6 8v8M8 8v8M13 11h4a3 3 0 0 1 3 3v5M13 14h2.5a1.5 1.5 0 0 1 1.5 1.5V19" />,
  internals: <path d="M7 3.5h10v7H7zM7 6h10M7 8h10M10.5 10.5 9.5 17h5l-1-6.5" />,
  cams: <><path d="M2.5 12h19" /><path d="M7 7.5a3 3.4 0 0 1 3 4.5 3 3 0 0 1-6 0 3 3.4 0 0 1 3-4.5zM16.5 16.5a3 3.4 0 0 1-3-4.5 3 3 0 0 1 6 0 3 3.4 0 0 1-3 4.5z" /></>,
  exhaust: <><path d="M2.5 9h4l1.5-2h7l1.5 2H19v5h-2.5L15 16H8l-1.5-2h-4" /><ellipse cx="19.5" cy="11.5" rx="1.5" ry="2.5" /></>,
  brakes: <><circle cx="11" cy="12" r="8" /><circle cx="11" cy="12" r="2.6" /><path d="M16.5 5.5 20 5v14l-3.5-.5M7 7.5h.01M6 13h.01M9 17h.01M10.5 6.5h.01M14 16h.01" /></>,
  pads: <path d="M3.5 13C6 8.5 18 8.5 20.5 13L19 18.5C16 15.5 8 15.5 5 18.5zM12 9.7v6.5M6.5 7.5C9.5 5.3 14.5 5.3 17.5 7.5" />,
  brakekit: <><path d="M3 6h5v4H3zM8 8h3c3 0 2 8 5 8h1" /><path d="M17 13h4v6h-4zM5.5 10v3" /></>,
  tires: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" /></>,
  gearbox: <path d="M5 6v12M12 6v12M19 6v6H5M5 4.5h.01M12 4.5h.01M19 4.5h.01M5 19.5h.01M12 19.5h.01" />,
  diff: <><circle cx="12" cy="12" r="4.5" /><path d="M2 12h5.5M16.5 12H22M2 9v6M22 9v6M12 7.5V3M10 3h4" /></>,
  chassis: <path d="M12 2.5v3M8 5.5h8M8 8.5l8-3M8 11.5l8-3M8 14.5l8-3M8 17.5l8-3M8 17.5h8M12 17.5v4" />,
  wing: <path d="M2.5 6.5c6-1.5 13-1.5 19 0v2.5c-6-1.5-13-1.5-19 0zM2.5 5v6M21.5 5v6M8 8.5 9.5 18M16 8.5 14.5 18M6.5 18.5h11" />,
  aero: <path d="M3 6h18l-1.5 3.5H4.5zM7 9.5 8.5 16M17 9.5 15.5 16M4 19.5c3-2.5 13-2.5 16 0" />,
  lightness: <path d="M8.5 7a3.5 3.5 0 1 1 7 0M6 7h12l2.5 13h-17zM12 17V11M9.5 13.5 12 11l2.5 2.5" />,
  bottle: <path d="M8 9.5C8 7.5 10 7 10 5.5h4c0 1.5 2 2 2 4V20a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 20zM10 5.5V3h4v2.5M14 4h4M8 13h8M8 17h8" />,
  extras: <path d="M13 2.5 5 13.5h6l-1 8 9-12h-6z" />,
  rims: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 10V3M13.9 11.4l6.7-2.2M13.2 13.6l4.1 5.7M10.8 13.6l-4.1 5.7M10.1 11.4 3.4 9.2" /></>,
  horn: <path d="M3 10v4h3.5L15 18.5v-13L6.5 10zM18 9.5a4 4 0 0 1 0 5M20 7a7.5 7.5 0 0 1 0 10" />,
  paint: <path d="M4 4h13v5H4zM17 6.5h3v5h-8v3M10.5 14.5h3v6h-3z" />,
  finish: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />,
  carbon: <path d="M4 4h16v16H4zM4 12h8V4M12 20v-8h8M4 8h4V4M12 8h4v4M8 12v4H4M16 20v-4h4" />,
  wingskin: <path d="M3 8c6-1.8 12-1.8 18 0v5c-6-1.8-12-1.8-18 0zM7 7v5M12 6.6v5M17 7v5M3 10.5c6-1.8 12-1.8 18 0M9 13l1 5M15 13l-1 5" />,
  cover: <path d="M4 7h16v10H4zM7 7V5h3v2M14 7V5h3v2M7.5 10.5h9M7.5 13.5h9" />,
  lamps: <path d="M4 7.5c5-2.5 9-1 9 4.5s-4 7-9 4.5zM16 8h5M16 12h5M16 16h5" />,
  grille: <path d="M3 8h18l-2 8.5H5zM7 8l1.5 8.5M11 8l.5 8.5M17 8l-1.5 8.5M13.5 8 13 16.5M4 12h16" />,
  bulbs: <path d="M9 16.5c0-2.5-3-3.5-3-7.5a6 6 0 0 1 12 0c0 4-3 5-3 7.5zM9.5 19h5M10.5 21.5h3" />,
  glow: <path d="M4 12l1.5-4.5h13L20 12v3H4zM7 15v1.5M17 15v1.5M3 20h18M6 18.3h.01M12 18.3h.01M18 18.3h.01" />,
  sidewall: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><path d="M8.3 6.2 7.3 4.7M12 5.2V3.5M15.7 6.2l1-1.5M8.3 17.8l-1 1.5M12 18.8v1.7M15.7 17.8l1 1.5" /></>,
  film: <path d="M3 17l5-10h9l4 10zM9.5 13.5l3-4M13 14.5l4-5" />,
  crew: <path d="M6 21V3.5M6 4h12l-3 4 3 4H6" />,
};

export function PartIcon({ cat, size = 22, className }: { cat: string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {DRAW[cat] ?? DRAW.extras}
    </svg>
  );
}
