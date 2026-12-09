/**
 * What سالم's free chat shows for a message, written out the way
 * SalemChat.tsx's answerLocally does it (the four searching branches), with
 * no shared code with lib/salem-suggest.ts. tests/salem-suggest.test.mjs holds
 * `finds()` to this, so a change to either side shows as a mismatch.
 * `m` is the esbuild bundle of the real modules.
 */
export function answerPath(m, index, text, ctx, clock) {
  const { places } = m;
  const bySlug = (s) => places.find((p) => p.slug === s);
  const slugOf = (h) => h.doc.id.replace(/^place:/, "");
  const areas = m.areaIndex(places);
  const screen = ctx ? m.onScreenIndex(ctx.shown.flatMap((s) => bySlug(s) ?? [])) : undefined;
  const intent = m.readFollowUp(text, ctx, null, areas, screen);
  const search = (q) => {
    const { hits } = m.answerOrder(q, m.search(q, index, { limit: 40 }), index, places, clock);
    return { hits, ranked: hits.filter((h) => h.doc.kind === "place").map(slugOf).filter(bySlug) };
  };
  if (ctx && intent.kind === "more") return m.nextPlaces(ctx);
  if (ctx && intent.kind === "refine" && intent.area) return (ctx.wide ?? ctx.ranked).filter((s) => bySlug(s)?.areaAr === intent.area).slice(0, 8);
  if (ctx && intent.kind === "refine") {
    const { hits, ranked } = search(intent.query);
    const within = m.withinAnswer(ranked, ctx);
    if (!within.length) return [];
    const keep = new Set(within);
    const inside = hits.filter((h) => h.doc.kind !== "place" || keep.has(slugOf(h)));
    const tokensOf = new Map(inside.map((h) => [slugOf(h), h.tokens]));
    const shown = m.formatShowPlaces(intent.query, inside, places).slugs;
    return m.fitFirst(shown, intent.added, (s) => ({ ...bySlug(s), tokens: tokensOf.get(s) ?? [] }), intent.query).slugs;
  }
  if (intent.kind === "new" || intent.kind === "refine") {
    const { hits, ranked } = search(intent.query);
    return ranked.length ? m.formatShowPlaces(intent.query, hits, places).slugs : [];
  }
  return [];
}
