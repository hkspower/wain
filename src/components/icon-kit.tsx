import type { SVGProps } from "react";

/** What every icon is drawn with (icons.tsx says why these numbers). */
export type IconProps = SVGProps<SVGSVGElement> & { className?: string };

export function base(props: IconProps) {
  const { className = "size-5", ...rest } = props;
  return {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
    ...rest,
  };
}

/** A dot. Zero-length path plus a round cap, so it matches the stroke weight
 *  everywhere instead of being sized independently. */
export const dot = (x: number, y: number) => `M${x} ${y}h.01`;

/* The second half of the set (22 December) is one path each, through this one
   component: the same picture as separate shapes, in less code. The PURE marks
   on its calls let the bundler drop the icons no page uses yet. */
export const line = (d: string) =>
  function LineIcon(props: IconProps) {
    return (
      <svg {...base(props)}>
        <path d={d} />
      </svg>
    );
  };
