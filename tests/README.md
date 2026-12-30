# Tests

Browser-driven tests that exercise the real game in headless Chromium —
no mocks, no stubs, reading live engine state.

```bash
npm run dev            # in one shell
npm run test:motion    # in another
```

## assets.mjs — the Blender build reaches the screen

Everything in `public/models` is optional by design: a missing file, a
renamed node or a swap that never fires all fall back to the procedural
build in silence. That is the right runtime behaviour and a terrible
testing story — every failure mode looks like success from the outside.

So this one asserts the authored geometry is *live*: the hero car's
Body/Canopy/Roof, all five parts of all four wheels (mirrored on the
left side), and that the palm crowns are the procedural ones from
`src/game/palm.ts` — no `palm.glb` in the manifest. It also
re-checks the envelopes the rest of the game is positioned against — a
0.36 m tire radius and 0.26 m section width — because a prettier tire
that is 5 mm larger would lift the car off its own shadow.

```bash
npm run test:assets
```

## physics.mjs — the tire model, measured

Launch, braking, cornering and crashing all draw on one grip budget now,
and this suite meters each of them with hand-stepped 1/60 s simulation:

- a full-throttle launch is **traction-limited** (~0-100 in 2.7 s stock,
  with measurable wheelspin) instead of the old 1.9 g teleport;
- braking is **grip-limited** — pads can out-torque a tire, the tire
  cannot out-grip the road — and lands in a plausible g band;
- the **friction circle** is real in both directions: full lock adds
  braking distance, hard braking blunts turn-in (understeer);
- **power-over** hangs the tail out with throttle alone, and the
  handbrake still out-angles it;
- **crash severity** follows the speed component into the wall: a
  glancing scrape and a steep plunge shed different speed, shake
  differently, and the steep one rebounds off the barrier.

It also parks the traffic before metering — a lesson, not a nicety: the
first run's readings were corrupted by a bumper, and untangling that
exposed a real collision-asymmetry bug where faster traffic slingshotted
the player to its own speed for free.

```bash
npm run test:physics
```

## bodyroll.mjs and body.mjs — how each car leans

One spring used to swing every car, so a pickup and a hypercar rocked at the
same speed and all of them hit the same hard stop at 1.43 g. Each car has its
own now (`src/game/chassis.ts`): how far, how fast, how well damped, and about
what height.

`bodyroll.mjs` needs no browser. It drives the real law with all seventeen cars'
own numbers and fails if somebody flattens it: the order of the cars, the soft
limit, a left-right flick, coilovers, which corner is loaded when you brake into
a bend, and the same lean at 20 frames a second as at 144.

`body.mjs` checks that the running game is on that law, five cars in one bend,
the rival and the traffic in it too, and every tyre staying where it is on the
road while the body goes over.

```bash
npm run test:bodyroll
npm run test:body          # needs npm run dev
```

## braking.mjs and racebrakes.mjs — the brakes, as a race uses them

The brake solver was right and the car still braked badly, because of what
reached it. A key and a phone button have two positions, and flat to the
floor locks any car sold without anti-lock: the 1,000 KD brakes stopped a
car later than the free ones. The gas went on pushing against the discs,
which doubled the distance. `src/game/pedal.ts` is the foot in between, and
these two hold it there.

`braking.mjs` needs no browser. It stops all seventeen cars on every brake
kit, dry and wet, and fails if a dearer kit ever stops one later; it checks
that a trigger can still be overdone, that turning hard on the brakes still
chirps without anti-lock, that a stop is the same length at 30 and 144 fps,
and that a rival with a lead lifts instead of stabbing its brakes.

`racebrakes.mjs` does it in the running game with real key presses, and
reads the rear lamps of a rival, a car in traffic and another player as
each of them brakes. Before this only your own ever lit.

```bash
npm run test:braking
npm run test:racebrakes    # needs npm run dev
```

## gas.mjs — the accelerator, and what a rival does with theirs

No browser. Drives all seventeen cars flat out on the engine's own
expressions and fails if the pull falls into a hole at a gear change, if a
car misses the 0-100 on its card, if a turbo cannot be felt, or if a rival
cannot be raced: the free car driven perfectly must beat the first one, and
driven badly must not.

```bash
npm run test:gas
```

## fullrace.mjs — a complete race, played end to end

The integration test the others cannot be: boot a brand-new player,
drive a full 7.3 km lap of the Gulf Road under autopilot, hunt the rival
down, flash them with the real F key, accept the challenge card by
clicking the real button, survive the pre-race film, run the battle out,
and confirm the result is banked into the career and the garage.

Two techniques make a real-time game testable at speed:

1. A **virtual clock** replaces `performance.now()` before any page
   script runs and is advanced in lockstep with the simulation. Lap
   timing, the three-second flash window and the cinematic all read that
   clock, so they behave exactly as they would in real time — just
   faster. Without it a stepped lap records a nonsense time.
2. The sim is **stepped by hand** at a fixed 1/60 s, so a lap is
   deterministic instead of hostage to headless frame pacing (which
   throttles to a couple of hertz with no compositor).

Input still travels the real paths: the autopilot steers through
`setTouchInput` (the touch/gamepad API) and the challenge is triggered
by genuine keyboard events and a real button click.

Winning is *not* asserted — the autopilot is a lane-holder, not a
racing driver, and the rival rubber-bands, so either outcome is a pass.
What must hold is that the lap completes and records a plausible time,
the challenge becomes a battle, the battle resolves, the result is paid
out, the renderer still draws a populated scene, and the console stays
free of errors.

```bash
npm run test:race
```

## fonts.mjs — the Arabic actually is the Arabic

Arabic fails quietly. A font that never loads, a variable that resolves
to nothing, a stack that was tree-shaken out of the stylesheet — all of
them fall back to something that still *draws*, so the page looks fine
to anyone not reading it. Worse, the usual fallback has no Arabic
coverage, so the shaper resolves letters individually and the word comes
out unjoined: legible-ish, and wrong.

So this asserts the type is real rather than plausible:

- all three stacks (`--font-arabic`, `--font-arabic-display`,
  `--font-arabic-sign`) resolve to a named family, and those families
  report as loaded;
- canvas text measures **differently from a generic fallback** — the
  only way to know the in-world signage is really drawing in the
  webfont rather than silently substituting;
- `.grn-ar` cancels what the Latin styles impose: no letter-spacing
  (it prises cursive letters apart), no uppercase transform, no
  synthesised italic, and `direction: rtl`.

```bash
npm run test:fonts
npm run check:arabic   # the text itself, not its rendering
```

`check:arabic` is the companion static check. `test:fonts` proves the
Arabic is *drawn* correctly; this proves it is *written* correctly, and
it catches the class of fault no reviewer spots by eye:

- **Presentation forms** (U+FB50–FEFF) pasted in where base letters
  belong. That is what you get copying rendered text out of a PDF or an
  image: it looks identical and breaks search, selection, and any font
  without those glyphs.
- **Invisible bidi controls** left over from a paste, fighting the
  `direction` and `unicode-bidi` the stylesheet already sets.
- **Tatweel** (kashida) used to hand-stretch a word — justification is
  the shaper's job.
- **Mixed digit systems** inside one Arabic string.
- **Borrowed words spelled two ways.** This is the one that actually
  bit: "turbo" was تيربو in the parts list and توربو on a car, and NOS
  was labelled نيتروجين — nitrogen, which is what goes in the tyres,
  not the nitrous oxide the part actually is.

The digit rule needed a second pass. Its first version flagged
`Flash 3× — لوّح بالضو ٣ مرات`, which is correct: the string is
bilingual and each half uses the digits of its own language. A linter
that reports correct text as broken teaches people to ignore it, so it
now only fires on strings with no Latin in them at all.

## check-english.mjs — and the English, which had nobody watching it

The Arabic had three linters. The English had none, and the gap showed
the moment anyone read it end to end: 139 part descriptions and every
inline label in `RaceClient.tsx` had never been compared with each
other. What turned up was not bad writing — it was **one fact written
twice and spelled two ways**.

```bash
npm run check:english
npm run check:english:rules   # the rules' own self-test
```

- **One spelling per word.** The shop sold "Sport Tires" to players its
  own onboarding had taught *tyres*; the settings line read "Every
  engine, tire, wind and radio voice, synthesised live" — American and
  British in one sentence. Like `check:arabic`'s تيربو list, `CANON`
  here is a record of decisions this game has already made, not a style
  opinion: a word earns a place only once both spellings are in the
  tree.
- **Identifiers are exempt, and that is the point.** The part ids *are*
  the American spelling — `id: "tires-sport"`, `cat: "tires"` — and
  they must stay: they are save keys, and the ports sync on id, slot
  and price rather than on display name. A spelling rule that could not
  tell a label from an identifier would demand a change that breaks
  every save in the wild.
- **No emoji in `src/game`.** `check:ui` covers `src/app/race` and
  `src/app/hub` only, which is how ⚡, ☕ and 🏁 came to be painted into
  billboard textures with a font stack containing no emoji at all. The
  crew crests in `rivals.ts` and `teams.ts` are exempt, as they are
  there — a crest is an emblem. `▶` and `◀` are Extended_Pictographic
  but belong to the game's allowed marks, so they are named rather than
  caught.
- **Every shown number names its locale.** See `test:digits` below.
- **A HUD message title is a fragment**, not a sentence. Every one of
  them is — "Out of fuel — بنزين خلص", "Hub disconnected" — except two
  night-closing messages that ended in a full stop.

Deliberately **not** checked, and the output says so: grammar, tone,
register, and whether a stated fact is true. Those need a reader.

## digits.mjs — the game reads the same on an Arabic phone

`n.toLocaleString()` with no locale does not mean "format this number".
It means "format it however the browser is set", and the browser this
game is built for is a phone in Kuwait. Every price in the garage went
through that call, so at `ar-KW` the shop read:

```
٤٠٠ KD        ٣٤٬٠٠٠ KD        ٨٦٬٠٠٠        255 km/h
```

Arabic-Indic digits inside English sentences — and beside them, in the
same card, a top speed still in Western digits, plus a redline reading
`7,000 rpm` because that one call had named `en-US`. Two digit systems
on one screen, and which you got depended on a setting the game never
read.

Nothing throws. Nothing looks broken in a Latin locale, which is
exactly why it survived: the machine that would have shown it is not
the machine it was written on. So this drives the garage in **both**
locales and fails on an Arabic-Indic digit in an English run.

```bash
npm run dev
npm run test:digits
```

The Arabic half never had the problem, because it converts on purpose —
`arabicNumber()` in `world.ts` writes ٠١٢٣٤٥٦٧٨٩ into the way-markers
and the pump board. `src/game/format.ts` is that same decision made on
the English side: `num()`, one named locale.

## mods.mjs — every part changes the car

A mod that only appears in a shop list is a lie told to the player. Each
new part is fitted here and metered against the same car without it,
stepping the sim by hand:

| Part | What it must do |
| --- | --- |
| Limited-slip diff | less wheelspin off the line, quicker 0-100 |
| Coilovers | turn-in survives heavy braking |
| Quick steering rack | the wheel answers faster |
| Roll cage | contact costs less speed |
| Drift tires | bigger angle than slicks, the grip peak |
| Close-ratio box | quicker roll-on than the tall one |
| Tall final drive | higher terminal speed than the close one |

Writing it surfaced two things about the tire model worth knowing.
Below roughly 176 km/h a stock car is **traction-limited**, so engine
and gearing mods do nothing there until you also buy tires — the first
version of the gearbox test measured a launch and found both boxes
identical, correctly. And `topSpeedBonus` is added to a ceiling in m/s,
not km/h, so the original ±8/18 was a far bigger swing than the copy
implied and made the *tall* box out-accelerate the close one everywhere.

```bash
npm run test:mods
```

## topspeed.mjs — fourteen cars, fourteen governors

Every car is limited at its own number, 180 km/h for the starter through
400 for the flagship, and the number has to be *true*: the engine solves
each car's thrust curve so drag meets thrust exactly at its limiter,
then a hard governor cuts fuel there. So this drives all fourteen flat
out on a pinned-straight road and checks each settles within 2 km/h of
what its card claims — a limiter the car cannot reach would be a lie
printed on a spec sheet.

It also holds NOS and a full twin-turbo build against the governor: a
modded starter climbs to exactly its raised limit and no further.

```bash
npm run test:topspeed
```

## vfx.mjs — the effects are effects, not decoration

Particles are the easiest thing in a game to "improve" without changing
a pixel, so nothing here trusts that a pool exists. Each effect is
provoked and then measured:

- **smoke** — every puff must have its own age and size (the old
  `PointsMaterial` pool shared one clock and one opacity across all 110,
  which is why a drift read as a flickering sheet), and it must spread
  and rise;
- **sparks** — thrown from the flank that actually touched the barrier,
  not the car's centre, and they must *bounce* off the asphalt rather
  than sinking through it;
- **brake rotors** — cold before braking, glowing after a hard stop,
  and cool again down the following straight;
- **exhaust** — a backfire on the throttle's falling edge at speed.

That last one started life as a 75%-chance effect, which made the test
flaky by construction. A hard lift at revs now always pops; the
randomness moved into how big the flame is, which is where it belonged.

```bash
npm run test:vfx
```

## flare.mjs — the hot things, toned down and held there

No browser. Four things in the night frame read as blown rather than
bright — a big red halo round every braking tail, a headlamp's white star
hanging off the back of the car, star glints on the wheel arches, and the
scrape sparks — and `src/game/flare.ts` fixes each where it is made, as
plain functions beside the GLSL that runs them. This holds the arithmetic:

- **bloom** — the bright pass weighs a pixel by the geometric mean of its
  luminance and its max channel and caps the excess at 5: a braking tail
  core goes into the blur at 1.48 instead of 2.60 at the stills'
  exposure, a white head core exactly as before, a 500 clearcoat glint at
  5, and across 100,000 seeded colours no pixel puts in more than the
  pass it replaced;
- **flare** — the head halo and star fade with the angle off the lamp's
  axis (none from behind), cap their share of the frame up close, and the
  patch is checked against three's own sprite shader, anchor by anchor;
  from behind they show only while a flash is firing — each material has
  its own floor under the fade, the film's three hits, the player's flash
  and the rival's reply lift it with their boost and put it back, and the
  film's CHALLENGE shot, flown on the engine's own camera numbers (159 to
  173 degrees off the lamps' axis), sees the flare whole at each hit's
  peak and not at all between;
- **sparks** — thousands of seeded showers flown through the real
  integrator never pass `SPARK.ceiling` (0.56 m; the old throw reached
  0.81), each spark still draws the same eleven numbers, and the shower
  is 24% dimmer at a pixel;
- **stream** — none of it draws from the world's shared stream.

```bash
npm run test:flare
```

## shine.mjs — the bright end, as a canvas read sees it

No browser. Most of the "spark and shine" in the stills and the
instruments was not in the light. The grade, the last pass to write the
canvas, passed the scene's alpha through, and the sky and every blended
surface leave it under 1. On screen that is invisible over the black
backdrop, but `toDataURL` and `drawImage` un-premultiply: a 60,141,222
noon zenith at alpha 140 came back 109,255,255, and the same frame was
0.01% blown read off the GPU against 8% through the canvas. This holds:

- **alpha** — the grade writes `gl_FragColor` once, at alpha 1.0;
- **floors** — car decals, plates, the painted stripe, both reflectors,
  the police band and the demon mark are night floors, scaled by the
  world's lamp level so they switch off in sunlight; the indicator and
  reverse lamps are not.

The pixels are `tools/shots/highlights.mjs` (`npm run check:highlights`):
blown share, single-channel clips and frame-to-frame sparkle on the chase
camera at night and at noon.

## audio.mjs — the sound is doing something

Audio is the easiest system to "add" without adding anything: a node
that exists but never gains, a panner that never moves, a mood that
never changes. Nothing here is taken on trust — every layer is fed the
condition that should raise it and read back off live WebAudio state.

- **tire roll** and **wind** rise with speed; the kerb rumble only buzzes
  when the car is actually running wide;
- **ambience** cross-fades — surf louder on the corniche, city hum louder
  inland — and the surf sits at the sea's coordinates, not in the middle
  of your head;
- the **rival's engine** is a positioned source at their car's position,
  and goes quiet when there is no rival;
- the **listener** rides the camera;
- the **rev limiter** stutters the engine gain against the governor;
- a **graze and a full crash** voice differently;
- **music intensity** opens the filter as a battle turns desperate.

```bash
npm run test:audio
```

## daynight.mjs — the day actually turns

A day/night cycle is easy to fake with a variable nothing reads, so
every hour sampled here is checked against the world it should be
changing: the sky gradient's top colour, the key light's strength, star
opacity, the streetlights' pools, the headlight beams. Then cycle mode
is left running for forty seconds of play to confirm the clock advances
at the rate the 16-minute day implies.

Daylight surfaced something that had been invisible for the whole
project: the road paint, kerbs, sign faces and city windows are all
emissive, because the game was authored at night and they had to be
readable in the dark. At noon they blazed like neon. They are now
registered by a single rule at build time — a faint emissive is night
dressing the sun will light for real, a bright one is an actual lamp —
and dimmed with the photocell. The line sits above lit windows and
below street lamps, tunnel strips, floodlights and the aircraft
beacons, which stay on in daylight because they do in life.

```bash
npm run test:daynight
GRN_STILLS=1 npm run test:daynight   # also writes /tmp/smoke/tod-*.png
```

## ik.mjs — the hands are on the wheel, not near it

IK is one of the few things in a game that is provable: an end effector
either lands on its target or it does not, and the error is a number in
metres. This drives the steering to five positions and measures how far
each hand ends up from the rim point it was solving for, checks an
unreachable target straightens the arm instead of producing NaN, and
confirms a spectator's neck stops at its limit and hands the rest of
the turn to their shoulders.

Since the rig went game-wide the same proof now covers everyone: the
feet are solved onto pedals that sink with the actual throttle and
brake inputs; the rival's driver turns their own wheel through a lane
change and looks over at you when you pull alongside; the grid crew
have neck joints and follow a run like the corniche crowd; and a
spectator's hand goes up for a car parked close — solved onto a moving
wave target, wags while it is there, and settles back to the authored
rest pose after the car has gone.

It earned its keep immediately. The first run measured errors up to
0.5 m with everything *looking* plausible, and the reason was two real
bugs: bone lengths are authored in the rig's own units while the target
and aim are in world space, and this rig sits under the car's 1.12x
presence scale, so the triangle was being solved for the wrong arm; and
the elbow was hinging about its own local X with no relationship to the
plane the shoulder had aimed in, so every joint angle was individually
correct and the hand still missed. The solver now lifts the bone
lengths into world units and builds the shoulder as a full basis, so
the elbow's hinge lands on the bend plane's normal. Error is 0 m at
every lock.

```bash
npm run test:ik
GRN_STILLS=1 npm run test:ik   # also writes /tmp/smoke/ik-driver.png
```

## masonry.mjs — the walls are built of something

The city's walls were a flat grey fill. They are now four masonry
layers — buff brick, ochre limestone, white render, formed concrete —
built as typed arrays by `src/game/masonry.ts` and spliced into the
facade material by `src/game/facadeSkin.ts`, so all of it is measurable
here without a browser: brick courses every 16 texels (75 mm) with
2.13-texel (10 mm) joints and the half bond 24 texels over, a 17.19%
mortar share against the analytic 17.19%, every layer's linear mean on
its target, a tile with no seam (measured against the same joint
inside the tile, since the joints sit on the tile's edge on purpose),
normals that lean the right way off a joint, the family weights per
building class, and an unmoved world draw count. It also checks every
splice point exists once in three.js's own shader and every uniform the
GLSL declares is supplied — a missed `replace()` fails silently — and
that the old wall comes out of a far, mip-averaged texel by coverage:
the roughness map's B carries each opaque texel's shading (wall 170,
floor band 137, its shadow line 82, surround 234), and every mix of the
window map's texel kinds gives back its glass, field and shaded-trim
shares the way the shader reads them. The lerp it replaced left up to
0.34 walls of the old slate in such a mix.

```bash
npm run test:masonry
```

## framepacing.mjs — hertz, and the cost of a frame

Covers refresh detection, the frame limiter, the under-refresh VRR cap
and the governors that key off them — and, since the reflection probe
was amortised, that a frame costs the same as its neighbours.

That last one is the one a throughput test cannot see. `CubeCamera.update()`
renders the whole scene six times in one call, so refreshing the probe
on a stride made every sixth frame cost about seven times its
neighbours: the average frame rate barely moved while every sixth frame
missed its vsync deadline, which is what a player feels as a stutter
rather than as a low number. The probe now renders face *n* on frame
*n* — same full refresh every six frames, cost spread flat — and the
test counts scene draw calls per frame and asserts they stay level
(327, 327, 327, … ) while the face index walks 0..5. Frame *rate* is
still only asserted when the browser can actually serve frames.

## menu.mjs — the front door

The main menu is the one screen where a broken build looks exactly like
a working one: a dark rectangle with some buttons on it. So this asserts
the menu is real. It comes *before* any engine exists, the five items
are the five items, the turntable behind it is drawing your own car
(a quarter of a million triangles, angle advancing), arrow keys move the
selection and wrap off both ends, each item opens the screen it
advertises, and starting the race disposes the turntable instead of
leaving it spinning behind the road.

Two things it cannot do the obvious way. The turntable cannot be checked
by reading its canvas back — WebGL discards the drawing buffer on
composite, so a scripted `readPixels` gets a screenful of zeros however
good the picture is; the scene reports its own frame count, triangle
count and angle instead. And the garage and credits open *over* the
menu rather than replacing it, so "the menu is gone" proves nothing —
each is identified by its own content. Frame *rate* is deliberately not
asserted: this suite runs on a software rasteriser where a detailed car
costs seconds a frame, so an fps threshold would measure the test box.

```bash
npm run test:menu
GRN_STILLS=1 npm run test:menu   # also writes /tmp/smoke/menu.png
```

## grade.mjs — the picture controls control the picture

Grading claims are claims about the histogram of the delivered frame,
so this reads frames back and computes that histogram rather than
trusting a uniform was set. Exposure must move the whole image and stay
monotonic; contrast must spread the histogram both ways; highlights must
move the top end **without** moving the shadows (otherwise it is an
exposure control wearing a different label); the bright end must lose
saturation as it clips; and auto-exposure must meter noon as brighter
than midnight and stop down for it.

Three of its first metrics could not tell the controls from no-ops, and
each was measuring in the wrong place: contrast on a night frame that
occupies almost none of the range, highlights via a clipped-pixel count
in a scene with no clipped pixels, and desaturation over a population
that was already white. Measuring contrast at noon, the top end by its
mean rather than a clip count, and saturation above the shoulder made
all three discriminate immediately.

Grading is measured on a STILL frame. The camera carries a
speed-scaled rumble, which a histogram cannot see but which destroys
any comparison of the *same pixel* between two shots — the dark pixels
land on a different part of the scene and read as though the highlight
control had lifted the shadows by a factor of two. Pinned at a
standstill, the same 349 dark pixels read 0.2075 / 0.2076 / 0.2075
across highlight recover / neutral / push, and saturation holds the
frame's luminance to four decimal places.

The exposure ladder took several attempts to get honest. Measured at night it swung sixty per cent
between identical runs and failed perhaps one run in three — the
lamps sit exactly on the bloom threshold at 0 EV, so a four per cent
lamp shimmer flips a large amount of glow in or out of the frame.
That is the least stable point in the entire pipeline and it says
nothing about whether the control works. Two smaller fixture lies came
out with it: the rival kept cruising through the measurement (parked
traffic, unparked rival — a lit car drifting into a night frame is
worth more than half the histogram), and the exposure pass carries
state between frames, so a single render after a settings change could
still show the *previous* shot's exposure and the ladder read
non-monotonic. Parked every frame, rendered until settled, and metered
at noon, the spread is under one per cent.

The two directions are asserted differently, and that is a statement
about this pipeline rather than a softened test. Up is strong and
discriminating (+64%). Down is asserted for direction only: the
grade's shadow toe and black-point rescale are fixed, so as exposure
comes down they lift the tone-mapped frame back up and the mean barely
moves (−1% to −3%). The practical consequence is that the exposure
slider's lower half does very little to a bright frame — below −1 EV a
daylight frame washes out rather than darkening. That is characterised
here rather than asserted away.

```bash
npm run test:grade
```

## framepacing.mjs — dynamic fps, v-sync, G-Sync

Panel-refresh detection, the frame limiter, the G-Sync-style
under-refresh cap, and the governors that key off them.

**Browsers lock rendering to v-sync and expose no way to switch it off,
and no web API reports or controls G-Sync/VRR.** So the web build's only
real lever is how often it accepts a frame — which it now does against a
*measured* panel rate rather than an assumed 60 Hz. The UE5 and Unity
ports drive v-sync and the cap directly, where the platform allows it.

The test asserts the pacing **logic** always — target resolution, frame
budgets, governor scaling — and only asserts achieved **throughput**
when the browser can actually deliver it. Headless Chromium throttles
requestAnimationFrame to about 1.4 Hz with no compositor, so measuring
frame rates against a cap there would be theatre.

## motion.mjs — game feel

Covers the two things that make a racing game feel like one, and that
nothing else in the pipeline checks:

**Motion** — FOV launch kick and speed stretch, camera speed rumble,
weight transfer under brake and throttle, body roll, camera roll under
lateral G, drift body yaw, and impact shake with its decay.

**Feedback** — brake lamps, speed streaks, haptics, and whether the
reduced-motion setting genuinely suppresses the pre-battle film rather
than merely claiming to.

### Two things this test does deliberately

**It steps the simulation by hand** at a fixed 1/60 s (`setPaused(true)`
then `update(1/60)`) rather than holding inputs across real frames.
Wall-clock holds were flaky for reasons that had nothing to do with the
code under test: frame timing varies, the car travels into different
track curvature mid-hold, and the lerped values — FOV, pitch, camera
roll — converge by a different amount every run. The same technique
keeps the drift physics test reproducible.

**It asserts mechanisms, not magnitudes,** where a magnitude would be
meaningless. Body roll is `heading * 0.06`, and heading is measured
against the *track*, so steering into an existing bend legitimately
builds almost none — the test checks that roll tracks heading exactly
(to 1e-4) instead of demanding a lean the formula cannot produce. Camera
roll is checked for responding and leaning *into* the turn, since at a
modest heading it is inherently a fraction of a degree.

An earlier version of this test reported four failures that were all
artifacts of sampling at instants rather than per frame. Brake lights,
for one, go 2 to 7 in a single frame and were being read on the wrong
side of it.
