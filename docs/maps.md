# The maps

`npm run test:map` and `npm run test:map-marks` need no browser; `map-pin`, `map-layout`,
`live-map`, `search-plan` and `one-app` (sections 6, 6b, 6c) run under `npm run test:hangout`.

## Pins, dots and names (23 December, «improve map»)

`src/lib/map-marks.ts` decides, `MapMarks.tsx` draws. Every place is always on the map,
where it is. Those with room are the logo's pin, with the name under it when that has room
too; the rest are a red dot, which becomes a pin as the map comes closer. Who gets the room
is the caller's order: the place being pointed at, then the first answer, then the next.
It replaced black discs with a number: at the size the map opens on, one of 25 stood over
the whole of Kuwait City, pins stood over the numbers, and no place said its name.

**A pin gives way to a dot.** Heads were kept off each other and laid over the dots, so on
the map a phone opens 13 of 28 dots stood under a pin, سوق المباركية among them. Now a place
whose head or tail would hide another place's dot is a dot itself, the first answer included;
only the place being pointed at may cover one. It costs one to four pins at each opening
view (13 to 9 on a phone, 18 to 15 on a computer, 7 to 6 beside the home list).

A finger is read by `markAt`, not by the links: a phone's browser pulls a tap onto the
nearest link, so a dot beside a picked pin opened that pin's place. Three places or more
under one finger bring the map closer instead of choosing. **A pin's own point counts like a
dot's:** a dot that is picked becomes a pin whose head stands 30px higher, and the second tap
on the same spot meant a neighbour, or nothing, at half of the places tried. And the pin's
drawing takes a tap only where the pin is a link (`--pin-hit`, which `MapPin` sets): on the
big map it must not, or the map never hears a finger that lands on a pin.

«الخريطة» (`src/components/app/MapView.tsx`) always has one place picked: a big pin with its
name on black, and its card at the front of the row, or lit in the column beside the map on a
computer and on a phone held sideways. The map goes to it when it opens. «موقعي» is asked for
by its button alone, kept in memory for ten minutes, and sent nowhere (`/privacy`). A name that
would stand half under the cards or the buttons is not written. The picked place's always is,
and a card that picks one slides the map until the name is clear of them. The street picture is
toned down by `.map-tone` (globals.css): OpenStreetMap's motorways are the pins' own red.

**The buttons are part of the frame.** On «الخريطة» the locate and zoom buttons stand over the
lower right corner, and the pins were framed as if they were not there: on a 375×667 phone the
zoom buttons hid half of a pin. `LiveMap`'s `fit` keeps their 44px clear on the right whenever
that costs no zoom step (every phone from 358px wide); at 320 it would halve the town, so it
does not. `live-map.test.mjs` holds it at three phone sizes. The zoom buttons are 42px inside
their border so the stack is as wide as the locate button.

**Its messages stand beside the buttons** (31 December). Where the cards are beside the map the
buttons are on the left, and the note that the streets did not arrive hid zoom-out there. On an
upright phone «موقعي» refused put its message over the zoom buttons for seven seconds, and they
took no tap. `live-map.test.mjs` holds both at five sizes.

**The list's map fills a computer's screen** (31 December). It was a square 432px on most
searches, with a third of an 800px window empty under it. `SearchMap`'s `fill`, which only the
computer's column passes, makes the frame as tall as the room under the header, down to a
shape of 0.45, and it hears the window's height as well as its width: a window made shorter
and not narrower left it under the screen. A phone's map and `MapView`'s still fallback keep
their 0.7–1.0. `search-layout.test.mjs` holds it.

**One credit on a place page.** While its map moves, the card under it drops its «©
OpenStreetMap»; the map's own is a link to the licence.

**A still map is street pictures, not a page** (`StillMap`, `still-tiles.ts`; 31 December).
It was OpenStreetMap's embed in a frame sandboxed to scripts only. A page locked that way
has no origin, so its requests carried no referrer — measured, whatever any policy said —
and the tile rules refuse a request without one. Giving the frame its origin back would
have given it its cookies back, so the page asks for the pictures itself, with
`crossorigin="anonymous"` (no cookie) and this site as referrer. They are laid by the pins'
own projection, so they cannot disagree; `map-pin` reads each picture's address to say
where every place on it must be, and `map-frame.test` holds the tile arithmetic. A frame
also added a step to the browser's history each time it moved; pictures add none.

**Write `left: 0; top: 0` on anything absolute inside a mark.** With neither side given, a
right-to-left page hangs it by its right edge: the small maps' pins stood a whole head west of
their places until `map-pin` measured the tip.

# Map accuracy

The claims that need a rendered page — a pin's height, a picture's fetch — are in
`tests/map-pin.test.mjs`.

Two questions decide whether a pin tells the truth: is the projection right,
and is the pin drawn where the projection put it. The first was already right.
The second was wrong by kilometres, and nothing said so.

## The projection is exact

`src/lib/map-frame.ts` is Web Mercator, matching the tiles under it, and it
holds up when measured:

| check | result |
| --- | --- |
| `project` → `unproject` round-trip | worst **1.98 × 10⁻⁹ m** — floating-point noise |
| every place inside its own frame | yes |
| bbox aspect vs frame aspect | equal to 1 × 10⁻⁹ |
| `frameWidthMetres` vs haversine | 0.0005% apart |

That last equality is the one that matters most and is easiest to lose. The live
map fits whatever bbox it is handed, growing the short axis (the embed these were
once drawn over did the same, and then **every** overlaid pin slid). The bbox is
therefore grown to an aspect the caller then applies to the frame, and both come
from `fitFrame`. The test asserts it rather than trusting it.

## The pins were not where the projection put them

`spreadPins` nudges overlapping pins apart so a stacked one can still be
tapped. Its only limit was one pin width — **a distance in screen units**.

That is fine on a tight view, where a pin width is a few metres of ground, and
ruinous on a wide one, where it is kilometres. Measured against this catalogue,
before the fix:

| view | frame span | worst pin displacement |
| --- | --- | --- |
| place page — Al-Khiran, phone | 230 km | **24.55 km** |
| place page — Failaka, phone | 64 km | 6.55 km |
| search — all 36 places, phone | 122 km | **10.93 km** |
| search — all 36 places, desktop | 122 km | 5.44 km |
| search — outdoors, phone | 122 km | 2.80 km |
| place pages, median of 36 | — | 61 m |

The median is 61 m, which is the nudge working as intended. The tail is the
problem: a place page whose subject has no near neighbours stretches its frame
to reach them, and then 8.9% of that frame is a different town. Al-Khiran's page
drew a pin 24.5 km from the place it named, and it looked completely ordinary —
a pin on a map, on the right coast, at the right sort of zoom.

### The fix

Cap the shift on the ground as well as on the screen:

```ts
export const MAX_PIN_SHIFT_M = 60;

export function pinShiftCap(f: MapFrame, sizeFrac: number): number {
  return Math.min(sizeFrac, MAX_PIN_SHIFT_M / frameWidthMetres(f));
}
```

Both callers — `SearchMap` and `PlaceMapFrame` — pass it. Afterwards every one
of those rows reads **60 m**, and the invariant is checked across 54 search
frames and 264 place-page frames at six real widths from 320 px up.

### Why 60 m

Taken from the data, not chosen. The two closest distinct places in the
catalogue are the Grand Mosque and Liberation Tower, **68 m** apart, so 34 m
each separates the tightest real pair; every other pair needs less. The median
gap between neighbours is 412 m, so 60 m is under a seventh of it and a pin
stays on its own block.

Where the cap bites, pins overlap instead of separating. That is the honest
outcome — the results list beside the map is the exact index, and an
unreachable pin is a smaller lie than a pin in the wrong neighbourhood. The
test confirms the cap did not simply switch spreading off: the same 35 pins
still move, and the 68 m pair still comes apart by a full pin width.

## The frame had no room for the pins in it

A pin points at its place from above it — the tip is the coordinate, the head is
just where the icon lives. The frame, meanwhile, was fitted to the **points**,
and it clips its overflow so the rounded corners hold. So the northernmost pin's
head was drawn outside the frame and cut off.

Measured in a browser across six queries and three place pages at three widths,
before the fix:

| | |
| --- | --- |
| pins drawn | 438 |
| pins clipped by the top edge | **79** (18%) |
| worst | قصر السلام, phone search — **23 of 32 px** gone |

Always the top result on the map, which is to say a place the search had just
decided was worth showing.

### The fix

`fitFrame` takes a `headroom` in pixels and the frame's width, and reserves it
above the northernmost point. `pinHeadroom(size)` in `map-marks.ts` derives the
number from the same two constants the pin is built from — how wide the logo's pin
has its head and how far down its tail ends, grown as hovering grows it — so the
frame cannot quietly stop matching the thing it makes room for.

The room comes out of the **bottom margin** first, because a pin's tip is its
bottom edge and the bottom therefore needs almost none. The frame only widens
when both margins cannot fit at the zoom it already has: over every category at
six widths, 32 of 54 frames did not widen at all, and the worst that did widened
by 16%. Afterwards: **0 of 438 clipped**.

`fitFrameAround` — the place page — gets the same reservation but is never slid
north. It centres its subject because the page is asking where the subject is,
so it widens symmetrically instead. The test asserts the subject stays dead
centre to 10⁻⁹ of the frame.

## The basemap was fetched twice on every phone

The frame's shape depends on how wide its box is: the aspect cap is tighter on a
phone (1.7 against 2.4) and the pin nudge is budgeted in pixels. That width was
**guessed** at 720 and corrected by a `ResizeObserver` in a `useEffect`, which
runs after paint.

On a desktop the guess was right. On a phone it was wrong every time, and the
correction was not free: the first frame was built at the desktop aspect, the
iframe fetched that bbox from openstreetmap.org, the observer then reported
358 px, and the whole thing was thrown away and fetched again — two cross-origin
round trips, two frame heights, and a white flash, on the device nearly all of
this site's traffic uses.

`useFrameWidth` measures in a **layout** effect instead, before the browser
paints, and the callers render nothing inside the frame until it returns a real
width. Two further details, both of which cost a second fetch on their own:

- `getBoundingClientRect().width` is the border box and `ResizeObserver`'s
  `contentRect` is the content box. The search map's frame has a 1 px border, so
  the two disagreed by 2 px — a different frame, a different bbox, another
  fetch. Both readings are now of the border box.
- The `<link rel="preconnect">` for the tile host lives in
  `src/app/search/page.tsx`, not in `SearchMap`: the map does not exist until the
  frame it stands in has been measured, by which time its pictures are already
  waiting on the handshake the preconnect is meant to have finished.

Measured after: **one** basemap fetch per query on a phone and on a desktop, and
one per place page. Both are asserted in `tests/map-pin.test.mjs`.

The map's own arithmetic was never the cost. `fitFrame + project + spreadPins`
over all 44 places is **0.38 ms**, and 0.11 ms for a typical 24-result set.

## The approximate coordinates said nothing about themselves

The places that carry `coordsUnverified` — «the right area, not the right
building», in the catalogue's own words; eight of 44 when this was written,
sixteen of 52 on 1 October, and `npm run audit:places` lists today's — were
read by nothing in the app. Their pin was drawn with the confidence of a
surveyed one, and the «الاتجاهات» button handed a driver the raw pair, which is
the one place the difference costs somebody a wrong turn.

Now, for the flagged places only, directions resolve against Google's own
listing by name and area, and the page says the pin is approximate. The rest
still route to their coordinate — a coordinate beats a name lookup every time it
is true.

## The audit was under-reporting coordinate precision

`scripts/audit-places.mjs` scored a coordinate's precision with `Math.max` of
its two axes, so a place was flagged only when **both** were coarse. A position
is only as precise as its **worse** axis. With `max`, Kuwait Towers'
`29.389, 48.0034` passed clean: the longitude's four decimals hid a latitude
quantised to a 111 m north–south grid — most of the way to the 68 m that
separates the two closest places in the catalogue.

Now `min`, and two places surface:

```
⚠ أبراج الكويت has only 3 decimal places (~±100m)
⚠ الأفنيوز has only 3 decimal places (~±100m)
```

**These are still open.** No geocoder is reachable from a build box — the
network policy denies everything outside the package registries — so the audit
can prove the data does not contradict itself but never that a place is where
the data says it is. Refining those two needs someone who can look them up.
Adding digits I cannot verify would make the number look precise without making
it true, which is worse than the warning.

## What is still not checked

- **Whether any coordinate is actually correct.** Everything here is internal
  consistency. A place could sit 500 m off in the sea and every test would pass.
- **Land versus water.** Failaka is genuinely offshore, so a naive check would
  need a coastline.
- **That OpenStreetMap serves the pictures.** `tile.openstreetmap.org` cannot be
  reached from this sandbox: what is checked is what they are asked with, and where
  each one is drawn.
