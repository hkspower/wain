# Body roll: every car leans its own way

Nothing here is live. The files are in `body-roll-changed-files.zip`, ready to drop over the project.

## Before and after

Each cell is **before / after**. Every number comes from the game's own code, at 60 frames a second.

| Car | Lean at 0.3 g | at 0.8 g | at 1.43 g | at 1.6 g | at 4 g | Time to settle | Goes past its mark by | Peak in a 1 Hz slalom at 100 km/h | Outer front wheel travel, braking into a corner |
|---|---|---|---|---|---|---|---|---|---|
| Jahra Pickup | 1.9 / 2.2° | 5.2 / 5.4° | 9.2 / 7.8° | 9.2 / 8.1° | 9.2 / 9.2° | 0.30 / 0.67 s | 3 / 15% | 5.3 / 6.8° | 108 / 126 mm |
| Sharq Hatch | 1.4 / 1.4° | 3.8 / 3.5° | 6.9 / 5.5° | 6.9 / 5.9° | 6.9 / 7.2° | 0.30 / 0.45 s | 3 / 7% | 4.0 / 4.0° | 93 / 96 mm |
| Zeta 300 GTR | 0.4 / 0.6° | 1.1 / 1.5° | 1.9 / 2.4° | 1.9 / 2.6° | 1.9 / 3.5° | 0.30 / 0.18 s | 3 / 3% | 1.1 / 1.6° | 62 / 72 mm |
| Sahara V12 | 0.6 / 0.9° | 1.7 / 2.4° | 3.0 / 3.5° | 3.0 / 3.7° | 3.0 / 4.2° | 0.30 / 0.38 s | 3 / 7% | 1.7 / 2.7° | 69 / 84 mm |
| Demon Hunter | 0.4 / 0.4° | 1.2 / 1.1° | 2.1 / 1.8° | 2.1 / 2.0° | 2.1 / 2.9° | 0.30 / 0.18 s | 3 / 1% | 1.2 / 1.2° | 46 / 62 mm |

- "Settle" and "past its mark" are for a sudden 0.8 g corner. The slalom is 0.9 g each way.
- Before, every car stopped dead at 1.43 g and every car took the same 0.30 s.
- The pickup and the hatch lean a little less than before at 1.43 g, because the lean now bends over gently instead of running into a wall. They still pass the old figure, or meet it, when pushed harder.

## What a player will notice

- The pickup rolls furthest, last, and rocks once before it settles. The GTR and Demon Hunter lean a little and are done at once. Every one of the 17 cars is different.
- In fast bends the quick cars keep leaning more as you push. They used to sit at one fixed angle.
- In a quick left-right the body comes up, crosses over and takes a set.
- The tyres stay where they are on the road while the body moves over them. On the pickup they used to slide about 5 cm sideways.
- Brake into a corner and the outside front goes down most. Power out and it is the outside rear.
- Rivals and traffic do the same, each from its own car. A rival changing lane now leans; before, it did not.
- The camera hardly banks: 1.6° at the very most, in any slide. It could reach over 10°. In the bonnet, bumper and driver views the horizon tilts half as much as the car.
- Coilovers make a car 35% flatter and about a quarter quicker.

## What changed in the code

- New `src/game/chassis.ts`: what each car weighs, how high the weight sits, how stiff and how damped it is. The lean is worked out from those with the real formula, then made 1.3 times larger for the chase camera.
- `src/game/attitude.ts`: the lean law itself. Soft limit, its own speed for each car, solved exactly, so 20 and 144 frames a second look the same. At 20 frames the old one ran in slow motion.
- `src/game/suspension.ts`: wheels are now held in place sideways as well as up and down.
- Small edits in `engine.ts`, `mods.ts`, `camera.ts`, `handling.ts` (a comment) and `wholecar.ts`.
- Grip, speed, brakes and steering are untouched. @SAME@
- Cost: about 0.05 ms a frame for all 48 cars, on this very busy machine.

## Tests

@TESTS@

## Not certain, or not done

- The car weights are my own figures, from the real car each one looks like. the owner may want some changed. They are one short list at the top of `chassis.ts`.
- Unity has no body lean at all, so there is nothing to match there.
- Unreal had already drifted from the web version, and its test was failing before this work. I made a matching `GRNMotion.h`, in `unreal-in-step.zip`. It is only proven with the small C++ test, not inside Unreal. If you leave it out, `test:motion-parity` fails, as it does today.
- The lean of other online players is still a plain saloon's, because the game does not send which car they drive.
@OPEN@
