# Bigger mod shop: report

## What is new
- A full-screen shop: shelves on the left, large part cards in the middle, the chosen part on the right with the car's seven numbers before and after, and one Buy & Fit button. Filters: All, Owned, Can afford, Best for this car.
- 72 new items (229 in total): 59 of mine, six of them brake pads, and the sound worker's 13 horns. The full list is in NEW-MODS.md.
- Money moves only on the button. Tapping a card chooses it.
- A car's own engine shows as fitted. The old shop sold a car its own engine at full price.

## Which test shows what
| Claim | Test |
|---|---|
| No car under 30,000 KD beats a standard Demon Hunter in 0-100, 200-0, grip or top speed | tests/modshop.mjs, section 4 |
| Every text's number is the part's real number; every paid part changes something | tests/modshop.mjs, sections 2 and 3 |
| Old saves load unchanged | tests/modshop.mjs, section 5 |
| Pads: the stopping table, the trades, no change when cold | tests/brakepads.mjs |

The balance test is a search, not a proof: it climbs from a full build on each of the 7 cheap cars and from 6 random builds on the closest one, for each of the four numbers. The Zeta 300 comes closest in 0-100: 2.56 s with parts against 2.54 s for Demon Hunter. The 200-0 stops are cold ones.

## Two choices to know about
1. **Turbo or not.** Cams, headers, ported head, pistons, injectors, fuel pump and flywheel add power only to an engine without a turbo or supercharger. Without that rule a Zeta 300 with everything fitted beat Demon Hunter to 100.
2. **The free pads fade.** After five hard stops from 200 they stop about 5% longer. Before, no car faded in five stops. Cold stops are the same as today.

## To merge
- Changes in mods.ts are marked "mod shop". build_mods.py with items.json (this folder) puts them into a fresh mods.ts and engine.ts, and stops with a message if a line it needs has moved.
- mods.ts needs the sound worker's horns.ts and menusound.ts, which are not in my zip. The sound worker's four Garage.tsx edits: the controller one is already in; the refusal sound now belongs in commit() in ModShop.tsx.
- Wings: the shelves "wing" and "wingskin" are ready and stay hidden until the items are in mods.ts. My balance test has to run again after that merge, and after the car-power and body-roll merges, because the margin in 0-100 is only 0.02 s.
- The showroom card shows a car's line if its record has `pulls` and `pullsAr`. The car-power copy has no such text yet.
- The Unity data has to be exported again after the merge (scripts/export-unity-data.mjs), or its check will report 157 parts against the web's number.
