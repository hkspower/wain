"use client";

import HomePicks from "@/components/HomePicks";
import StartBar from "@/components/StartBar";

/**
 * What sits right under the hero: the desktop start bar and the quick picks.
 * One lazy piece rather than two, because the home page's chunk loads on most
 * other routes (HomeLazy.tsx) and every `dynamic` there adds a loader to all
 * of them: a second one put /callcenter over its 178K budget on 9 December.
 *
 * The picks are not standalone:hidden like the search link below them: the
 * installed app's tab bar has search, not these.
 */
export default function HomeBelowHero() {
  return (
    <>
      <StartBar />
      <div className="bg-sand-50">
        <div className="mx-auto max-w-6xl gutter pt-3 sm:pt-4">
          <HomePicks />
        </div>
      </div>
    </>
  );
}
