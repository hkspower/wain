# Carbon rear wings

Eight carbon wings, for every car in the game. They are real 3D parts, they change how the car drives, and the shop can sell them.

## The set

| # | Wing | Arabic | Downforce at 250 km/h | Less slide | Top speed | Price |
|---|---|---|---|---|---|---|
| 1 | Carbon Ducktail | سبويلر ذيل البطة | +0.3 | 3% | no cost | 180 KD |
| 2 | Low Street Wing | جناح شارع نازل | +0.5 | 5% | no cost | 260 KD |
| 3 | GT Wing (old id `spoiler`) | جناح جي تي | +0.8, and +0.1 grip | 8% | -2 km/h | 300 KD |
| 4 | Swan-Neck GT Wing | جناح رقبة البجعة | +1.1 | 10% | -3 km/h | 720 KD |
| 5 | Double-Plane Race Wing | جناح سباق طابقين | +1.5 | 12% | -6 km/h | 1,150 KD |
| 6 | Time-Attack Wing | جناح تايم أتاك | +1.9 | 15% | -10 km/h | 1,600 KD |
| 7 | Active Air-Brake Wing | جناح متحرك | +1.2, and +2 braking | 10% | -3 km/h | 2,400 KD |
| 8 | Demon Wing | جناح الشيطان | +1.4 | 12% | -5 km/h | 1,900 KD |

Forged carbon is a second finish for any of them: 240 KD, looks only.

## What was wrong and is fixed

The shop's GT Wing was drawn only on the old bodies. On the nine new cars you paid, got the grip and saw nothing. Now the wing you buy is on the car, in the race, the menu and the shop.

## How it works

- **Fit.** The game looks at the tail of the car and finds the boot lid, the roof edge or the tailgate by itself. There is no hand-made list to go out of date. The hatch wears its wing on the roof edge, lower than on a saloon. The pickup wears it on the tailgate.
- **The car's own wing comes off** when a shop wing goes on. On Demon Hunter its uprights go too.
- **Factory Tail** is a free part in the same slot, so you can always go back.
- **Factory wings count.** An attack-kit car that comes with a wing (Demon Hunter, Zeta 300 GTR, Kaiju R, Efreet RX Kai, Storm S8) loses that wing's 0.6 of downforce when a shop wing takes its place. So a ducktail on the Zeta 300 GTR gives less downforce than the wing it came with. The shop's before and after numbers show this.
- **The active wing** stands up under the brakes with the tilt the game already had, and now it also slows the car.
- **Carbon.** Real 2x2 weave: 3 mm strands in the game, 2.5 mm in the pictures, the same size on every wing.
- **One small file**, `public/models/wings.glb`, WINGS_KB KB, loaded once and only if a wing is fitted.

TESTS_SECTION

## For the person who puts it in

- Copy the zip over the project. The server's price list changes too (two free parts for every car), so **deploy the site and the server together**.
- The new shop screen keeps its shelves in `shopCats.ts`. It needs two more lines: `wing` (WINGS, الأجنحة) and `wingskin` (WING CARBON, كاربون الجناح). My zip has them in the old `Garage.tsx`.
- `grip.ts` is not changed. The airbrake is one function in `aero.ts` and three lines in `engine.ts`.
- To make the file again: `cd tools/blender && python3.13 build_wings.py`.

NOTDONE_SECTION
