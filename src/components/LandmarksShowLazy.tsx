"use client";

import { useLate } from "@/lib/useLate";

/**
 * LandmarksShow in a script of its own, because the home view draws it and the
 * other views of the one-screen app do not.
 *
 * Its room is held until it is here, or the cards under it jumped. If it does not
 * arrive there is no section and the home page stands without it: through
 * `next/dynamic` that was an error thrown in render, which took the whole
 * screen down (useLate).
 */
export default function LandmarksShowLazy() {
  const { got, failed } = useLate(() => import("@/components/LandmarksShow"), true);
  if (got) return <got.default />;
  if (failed) return null;
  return (
    <div aria-hidden="true" data-landmarks-room="" className="col-span-full my-2">
      <div className="mb-2.5 min-h-tap font-display text-xl">&nbsp;</div>
      <div className="aspect-[6/5] min-h-[15rem] w-full rounded-3xl bg-coral-50 sm:aspect-video" />
    </div>
  );
}
