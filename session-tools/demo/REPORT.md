# Night Racers sample race: report

## Status

The sample is written, but it has not been run yet. The type-check, the node
tests, the dev-server run and the browser test are queued in a pipeline
(`scratchpad/demo/logs/pipeline.sh`). It waits for the machine to fall to load
below 8 with at least 4 GB free before each step. Load was 11 to 15 for more
than an hour, so nothing has run. There are no screenshots yet.

Logs will appear in `scratchpad/demo/logs/`:
`tsc.log`, `node-tests.log`, `dev-status.log`, `demo-test.log`, and
`pipeline.done` when it finishes.

## What the sample is

- `/demo` (English) and `/demo/ar` (Arabic).
- One two-kilometre sprint on the Gulf Road against one rival: Abu Shanab
  (Salmiya Street Kings, Hawally Sport 2T), the first rival in the game.
- The rival holds a fixed 150 km/h for the whole race (`SAMPLE_RIVAL_KMH` in
  `src/demo/sandbox.ts`). In the full game the rival matches the player's car.
- The race starts with the game's rolling start (three horns, then GO). The
  two kilometres are counted from GO. The engine's own rule decides the
  result: whoever has more SP at the end wins.
- There is no painted finish gantry. The finish is the 2 km mark on the
  odometer, as it is in the game.
- The result screen shows won or lost, the place (1st or 2nd), the time from
  GO, the top speed, and one line about the full game.
- No account, no hub, no challenges, no shop, no garage save.

## The car: Sharq Hatch

- It is free in the showroom (price 0), so what a visitor drives is what any
  new player can have in the full game.
- It has one of the lightest body models (`whole-mini.glb`, about 650 KB).
- The Jahra Pickup costs 6,000 KD and is a V8 truck. The Black Demon is the
  game's most expensive car.
- The car is fixed: no parts, the default build, and the default balance of
  10 KD.

## How it stays separate from the full game

- **Storage.** The demo page replaces `window.localStorage` with an in-memory
  store before the engine loads (`src/demo/sandbox.ts`). It fails closed: if the
  browser refuses the swap, the race does not start. The demo never reads or
  writes the real localStorage. The test plants a real-looking player save,
  logs every call that reaches the real Storage methods, and compares the save
  byte for byte after a full race.
- **A judgement call.** The engine is shared with the full game and still calls
  its career code, which uses the game's key names. Those calls land in memory
  and are dropped on reload. Nothing from the player's storage is read into the
  sample. If you want the stricter form, with no call to any `gulf-road-nights-`
  key at all, the career code in `engine.ts` (about 34 call sites) needs a flag.
  That is a larger change to the full game's engine, so I did not make it.
- **Engine change.** Three small hunks in `src/game/engine.ts`: a field, a
  branch in `updateRival` that is used only when the sample sets a fixed pace,
  and a `startSampleRace` method. The full game's path is unchanged. This is
  delivered as `patches/engine.patch`, because the working tree already has
  other people's uncommitted edits in that file.
- **Night.** The sky is fixed at night (`setSky("night")`), so the clock does
  not run on under the race and every visitor sees the same sky.

## Files

New:
- `src/demo/sandbox.ts`: the memory store and the seeded sample garage.
- `src/demo/copy.ts`: the English and Arabic words.
- `src/demo/SampleRace.tsx`: the start screen, the race view, the touch pads and
  the result screen.
- `src/app/(en)/demo/page.tsx`: the English route.
- `src/app/(ar)/demo/ar/page.tsx`: the Arabic route.
- `src/components/TryDemo.tsx`: the "Try the demo" link. It is not placed on any
  page yet.
- `tests/demo.mjs`: the browser test.

Patches (paths relative to the project):
- `patches/engine.patch`: the engine change.
- `patches/package.patch`: one line, `test:demo`.

The zip is `scratchpad/demo/demo-sample.zip`. Apply the two patches to the live
tree yourself. The engine patch is against the working tree as it was at
01:58 UTC, so check it again before applying.

## Tests

- `tests/demo.mjs` (desktop, storage snapshot, network, errors, phone touch,
  landscape pads, Arabic). Written, not run.
- Type-check (`tsc --noEmit -p .`). Queued, not run.
- Node tests touching the shop, storage and engine: `shop`, `quests`,
  `community`, `distance`, `names`, `showroom`, `crews`. Queued, not run.

## What the live website would need

- Copy the route folders, `src/demo`, and `src/components/TryDemo.tsx` in.
  Apply `patches/engine.patch` and `patches/package.patch`.
- Put `TryDemo` on the homepages. The suggested places are
  `src/app/(en)/en/page.tsx` near the `/race` call to action (around line 87)
  and `src/app/(ar)/page.tsx` near line 76. I did not change either page, as
  you asked.
- Add `/demo` and `/demo/ar` to `src/app/sitemap.ts` (around line 11).
- The Arabic address is `/demo/ar`, not `/ar/demo`. `next.config.ts` redirects
  every `/ar/...` address to `/...`, so `/ar/demo` would never reach the page.
  The site's own pattern is Arabic at the root and English under `/en/`. If you
  want that pattern, English would be `/en/demo` and Arabic `/demo`. That is a
  change to the route folders only.
- No security header or CSP change is needed. The demo uses the same origins as
  `/race`: the site itself and the asset CDN.
- The live site was not in this copy. The demo has not been checked against its
  navbar, footer, cookie notice or search-engine work.

## Uncertain

- The rival's 150 km/h is a guess. The test is meant to show whether a
  throttle-only drive gives a sensible result. I will tune it from that run.
- Sound may stay silent until the visitor's first gesture. I have not verified
  this.
- Mid-phone performance has not been measured on a device. The demo loads the
  same engine code and car model as `/race`, and it adds no new large files.
- Only the development server has been used. No production build has been run.
- The Arabic copy was written here and needs a native speaker to check it.
- Both pages are set to be indexed. Decide whether you want that.
