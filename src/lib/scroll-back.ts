/**
 * Puts a reader back where they were, as soon as there is enough page for it.
 *
 * What was left comes back in pieces: for a moment the page is shorter than the
 * place it was read to, and a scroll there lands short of it. So it is tried
 * again on every frame, for a second. A finger, a wheel or a key in the
 * meantime calls it off: a page that jumps out from under a thumb is worse than
 * one that forgot.
 *
 * The first try is made at once, so from a layout effect a page that is already
 * tall enough is never painted at its top.
 */
export function scrollBack(y: number, of: Element = document.documentElement): () => void {
  let frame = 0;
  const until = performance.now() + 1000;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(type, stop);
  };
  const go = () => {
    if (of.scrollHeight - of.clientHeight >= y) {
      of.scrollTo({ top: y, behavior: "instant" });
      stop();
    } else if (performance.now() < until) frame = requestAnimationFrame(go);
    else stop();
  };
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(type, stop, { passive: true });
  go();
  return stop;
}
