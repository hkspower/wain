import type { ReactNode } from "react";

// One set of line icons for the website's feature cards, drawn on a 24-unit
// grid with the current text colour. Replaces the emoji the feature copy
// carries, so the icons match each other and the site's type.
const PATHS: Record<string, ReactNode> = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  flash: <path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z" />,
  wrench: (
    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6 2.4-2.6Z" />
  ),
  rain: (
    <>
      <path d="M7 16a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.6 1.6A3.5 3.5 0 0 1 17.5 16Z" />
      <path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />,
  speech: (
    <>
      <path d="M4 5h16v11H9l-5 4V5Z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
};

/** The emoji the copy uses, mapped to the icon that replaces it. */
export const ICON_FOR_EMOJI: Record<string, string> = {
  "🕛": "clock",
  "💡": "flash",
  "🛠️": "wrench",
  "🌧️": "rain",
  "🌙": "moon",
  "🗣️": "speech",
};

export default function FeatureIcon({ emoji, className = "size-7" }: { emoji: string; className?: string }) {
  const name = ICON_FOR_EMOJI[emoji];
  if (!name) return <span className="text-3xl">{emoji}</span>;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`${className} text-accent-400`}
    >
      {PATHS[name]}
    </svg>
  );
}
