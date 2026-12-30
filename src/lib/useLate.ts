import { useCallback, useEffect, useState } from "react";

/**
 * A piece of the app that comes in a script of its own, on the first need.
 *
 * Not next/dynamic. The app and the call sit in the root layout, outside every
 * error page, and there a script that does not arrive (a dropped line, a page
 * left open across a deploy, the installed app with no signal) is an error
 * thrown in render: the whole site became Next's English «Application error»,
 * tabs and all (23 December; the call met it first, see WainAi.tsx). A plain
 * import() that fails is a rejected promise: the page stays, and the piece can
 * be asked for again, because webpack forgets a script that failed.
 */
export function useLate<M>(load: () => Promise<M>, wanted: boolean): { got: M | null; failed: boolean; again: () => void } {
  const [got, setGot] = useState<M | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!wanted || got) return;
    let live = true;
    setFailed(false);
    load().then(
      (m) => live && setGot(() => m),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
    // `load` is a new function each render, and always the same script.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, got, tries]);
  return { got, failed, again: useCallback(() => setTries((n) => n + 1), []) };
}
