# The game's sound, mastered

Measured, not guessed: the real game was driven through its scenes, everything it told its sound engine was
recorded, and that recording was played back through the old code and the new code. So both columns are the same
drive, and the numbers repeat exactly. The meter agrees with ffmpeg's to a tenth.

LUFS is loudness as the ear hears it. Closer to 0 is louder; 3 is clearly louder, 10 is about double.

| Scene | Loudness, old → new | Loudest 3 s, old → new | True peak, old → new | Harsh band, old → new |
|---|---|---|---|---|
| Main menu music | -30.2 → **-18.6** | -28.2 → -16.6 | -17.0 → -4.9 | -14.9 → -15.8 |
| Standing still by the sea | -17.7 → **-19.1** | -17.4 → -18.9 | -6.1 → -7.0 | -24.2 → -25.0 |
| Cruising at 100 km/h | -17.2 → **-16.6** | -16.9 → -16.3 | -4.9 → -4.3 | -21.8 → -20.7 |
| Full throttle, then the tunnel | -9.0 → **-13.4** | -5.6 → -12.0 | -0.2 → -2.0 | -10.7 → -11.7 |
| Nitrous | -9.8 → **-13.0** | -9.2 → -12.5 | -0.7 → -2.5 | -8.9 → -10.5 |
| Drift | -11.4 → **-14.0** | -11.1 → -13.5 | -0.9 → -2.9 | -12.9 → -14.4 |
| Hard braking | -16.9 → **-17.0** | -15.2 → -15.6 | -1.4 → -2.3 | -12.7 → -15.9 |
| Into the barrier | -11.3 → **-13.8** | -11.1 → -13.4 | -0.2 → -2.8 | -11.0 → -13.2 |
| Rain at 100 km/h | -11.1 → **-14.8** | -10.5 → -14.4 | -2.2 → -3.8 | -5.9 → -11.8 |
| Rival talking | -14.2 → **-15.3** | -12.6 → -14.8 | -1.9 → -3.7 | -17.6 → -18.2 |
| Race start with horns | -11.9 → **-13.2** | -10.8 → -12.3 | -1.5 → -3.1 | -14.6 → -15.5 |
| Flat-out battle, tunnel, crash | -7.9 → **-11.6** | -5.8 → -11.1 | -0.2 → -2.3 | -11.1 → -12.8 |

Targets: driving about -16, loud moments no higher than about -11, peaks at or below -1. All met. From a parked car
to a crash the sound still grows by 9 dB (10 before). No sample clips in either version. Left and right are within
about half a dB, and in mono nothing in the race loses more than half a dB (the menu music loses 0.8, as before).

## What was wrong, and what changed

- **The tunnel blew the sound up.** Its echo was about 20 dB louder than the car making it, so every trip through
  the underpass buried the engine and pushed the limiter by 25 dB. The echo is now under the car, as an echo is.
- **You could hardly hear the music.** It sat 12 dB under a cruising car, and at -30 in the main menu. Now it stands
  well back while you are parked, comes forward as you pull away, and is about 6 dB under the car at a cruise. The
  menu is nearly as loud as the road.
- **A hidden boost.** The browser's compressor adds 3.4 dB to everything by itself. It is now cancelled, and the
  limiter really sleeps in normal driving. In a flat-out battle it moves by less than 1 dB, so the music does not
  breathe with the engine.
- **Voices jumped out.** They were 2 dB over the driving; now they are level with it and the car steps back
  further. Words stand 10 dB clear (9.5 before), and the quietest ones 7 dB (4.5 before).
- **Rain was as loud as flat out,** most of it hiss. Down, and duller.
- **At 100 km/h there was no road.** Tyre and wind noise were almost silent; they are there now, and full throttle
  is 3 to 4 dB over a cruise instead of 7 to 8. All six engines land within about 1 dB of each other.
- **The nitrous stuttered.** With the bottle empty and the button held, its kick fired eight times in under a
  second. Once now.
- **Impacts are held on their own channel,** so a crash no longer pulls the music down.

No delay you could hear: the same single limiter as before (6 ms), and 6 ms more on voice lines only. Added cost: a
few native nodes, no scripts.
The Music and Effects sliders and mute work as before.

## Menu sounds

Five short sounds drawn in code, no files: **move** (a light lever click), **open** (rising), **back** (falling),
**confirm** for START ENGINE, sending a challenge and buying (a relay and one turn of the engine), **refuse** for
locked or too expensive (a dull double knock). 47 to 134 ms. Moving is about 7 dB quieter than confirming, and the
pitch varies slightly each time.

They are wired once for every menu, not button by button. Tested on the real page with keys, mouse, a finger and a
gamepad: exactly one sound per move, none on page load, none with Effects at zero.

Moving on Settings sliders and switches ticks once per change.

Found on the way: opening the garage left the gamepad stuck on the main menu's button. Fixed.

## Horns

Twelve, drawn in code: an electric horn, an air horn, an old motor-driven one and Demon Hunter's growl are four
different machines, not one tone at twelve pitches. A tap and a hold both finish properly: the old one winds up and
runs down, a rhythm always ends on a beep. Pitch goes by the car's length, as before.

- The player's car has its own, or the one fitted in the shop. Rivals lean on theirs when you overtake them in a race,
  traffic honks when you cut it close at speed, and the note falls as a car goes by.
- The race start always uses three plain horns, whatever is fitted.
- Over a driving car a held horn lifts the whole sound by 4 to 6 dB, and nothing clips. They follow the Effects slider and mute.
- Checked by measurement, not by ear.

Demo, one file per horn and the sheet of names are in `horns/`.

## Tests

<!--tests-->
| Test | Result |
|---|---|
| Everything compiles, on top of the project as it is now | yes |
| `horns` | pass, on the final code |
| `mastering`, `musicmix`, `loudness`, `voices`, `sfxcondition` | pass, before the last change to the music's level; run again: waiting for the machine |
| `menusounds` (real page) | pass, before the horns were added; run again: waiting for the machine |
| `soundtiming` (real page) | pass, before the last change to the music's level |
| `audio` (real page) | all but two checks passed. One was right: a parked car was too loud next to a crash. Fixed, and measured offline (2.3x, was 1.7x; the old mix 2.5x). The other says the Effects slider at 0 leaves something on: being checked. New run: waiting for the machine |
| `radio` (real page) | its ducking check failed because it now hears the music. Test corrected; the new run ran out of time on the busy machine and is waiting |
<!--/tests-->

## Still not right

- **Nobody has listened yet.** All of this was judged by measurement. the owner's ear decides, above all on the zaffa rhythm,
  the Gulf three-note, Demon Hunter's growl and how loud the music is.
- **Not tried on a real iPhone or a real phone speaker.** The menu sounds start on the first touch by design, and the
  phone figures come from cutting the sound to 180 Hz to 12 kHz.
- **The Music slider at 100% is too much for the limiter.** Cruising is then about -12 LUFS and the limiter works all
  the time (6 dB at worst). Nothing clips, and the normal setting is fine.
- **The main menu cannot be steered with a gamepad,** only the garage can. It was so before; there is no sound to add
  until it can.
- Two of the scenes (race start, flat-out battle) were put together from recorded pieces, not driven in one go.

## Files

Everything is in `sound-changes.zip`, at the project's own paths.

New: `src/game/mastering.ts`, `src/game/menusound.ts`, `src/game/horns.ts`, `src/app/(en)/race/useMenuSounds.ts`,
`tests/mastering.mjs`, `tests/menusounds.mjs`, `tests/horns.mjs`.

| Changed | What |
|---|---|
| `src/game/sound.ts` | new master chain; echo level; layer levels; ducking; nitrous; mute reaches the menus; the horns |
| `src/game/music.ts` | the music's place in the mix, how it rises with speed, and the master chain for the menu |
| `src/game/voice.ts` | voice lines go through the speech chain |
| `src/game/sfx.ts` | `ui-tap`, `ui-confirm` and the new `ui-refuse` play the drawn sounds when there is no recording |
| `src/app/(en)/race/Garage.tsx` | 4 small edits: gamepad entry, no second sound on tabs, refuse, buy a car |
| `src/app/(en)/race/RaceClient.tsx` | **merge with `patches/RaceClient.patch`**: 1 import, 1 block after `menuItemsRef.current = menuItems;` |
| `src/game/engine.ts` | **merge with `patches/engine.patch`**: which horn is fitted, the starter's horn, traffic and rivals |
| `tests/audio.mjs` | the horn section is rewritten for the new horns |
| `tests/radio.mjs` | the ducking check now quiets the music too, as its own comment says; it was too faint to matter before |
| `package.json` | 3 lines, in `patches/package-lines.txt` |

Both patches were applied to the project as it stood at 01:40 UTC and the whole thing compiles. The other files had
not changed since I copied them. The shop's part (`mods.ts`, items) comes from the shop work; mine runs without it.
