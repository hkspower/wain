# Authored 3D models — the Blender asset build

The game's high-detail geometry is modeled in Blender and swapped in over
the procedural build at load (`src/game/models.ts`). Each file holds
geometry only; if one is missing or fails to load, the procedural version
simply stands — nothing waits and nothing breaks.

| File | Meshes | Replaces |
| --- | --- | --- |
| `car-{sedan,zx,gtr,rx7,hatch,pony,pickup,super,suv}.glb` | Body, Canopy, Roof | the bevel-extruded body shells — all nine silhouettes |
| `wheel-{5,6}.glb` | Tire, Barrel, Alloy, Rotor, Lugs | the hero wheel (5-spoke cast / 6-spoke forged) |
| `whole-<name>.glb` | the whole car: body, glass, lamps, and the four wheels as `wheel-{front,rear}-{left,right}` nodes | the entire profile-and-trim build, for a car whose record sets `whole` (`src/game/wholecar.ts`). Made by `tools/blender/import_blend_cars.py --whole` |
| `whole-demon.glb` | Demon Hunter, Demon Hunter's own body: three wheels, as `wheel-front-centre` and `wheel-rear-{left,right}`. They only mark where a tyre stands and how big it is; the game puts its own wheels there | the same, plus the facts a mesh cannot say (camera spots, exhausts, lamp glow, ground shadow), in the root node's `extras`. Made by `tools/blender/build_demon_hunter.py --wheels <a Demon Hunter GLB> --game public/models/whole-demon.glb` |
| `wings.glb` | the shop's eight carbon rear wings: a node to a wing (`ducktail`, `street`, `gt`, `swan`, `double`, `attack`, `active`, `demon`) with its measurements in `extras`, and under it a node to a part, whose `role` says how it is fitted | the car's own wing, on a car that has bought one. Fetched only then. `src/game/wingfit.ts` finds the place on the car and bends the parts to it, `src/game/wings.ts` hangs them. Made by `tools/blender/build_wings.py` from `wings_shape.py` and `carbon_cloth.py`; UVs are tenths of a millimetre, so the weave (3 mm tows) is one size on all of them |
| `driver.glb` | Helmet, Visor, Glove, Wheel, Pedal | the driver at the wheel. These hang off joints the IK solver moves every frame, so each part is modelled in its own joint's local frame and dimensioned from `src/game/rig.ts` (via the `rig` block in `profiles.json`) — an authored rim at the wrong radius leaves the solved hands gripping thin air |

`build.json` records what the last build produced — quality preset,
settings and per-file triangle counts.

## Quality: ship `max`, not `ultra`

There is an `ultra` preset above `max`. It is measured and it is not
worth it: 2.3x the triangles and 2.8x the file size for a picture that
is indistinguishable from `max` at every camera this game uses — the
body bevel at `max` already resolves finer than a pixel. The reasoning
and the numbers are in the comment above `QUALITY` in
`tools/blender/build_assets.py`. Do not ship it without re-measuring.

## All nine silhouettes

`profiles.json` and `build_assets.py` cover every `BodyStyle` the fleet
uses — sedan, zx, gtr, rx7, hatch, pony, pickup, super, suv — because a style
with no profile was a style whose silhouette could change and nothing
would notice: `scripts/export-car-profiles.mjs` used to hardcode just
the four that already had a shipped GLB, so a pickup or a hatch profile
could go stale or break outright with the exporter silently skipping it.

Coverage and shipping are two different questions, and for a long time
the answers differed. `AUTHORED_SHELLS` in `src/game/models.ts` is the
second question — which styles have actually had `npm run sync:models`
run and their GLB committed — and it listed only the original four,
because building the other four needs a real `bpy` run, the one step
here that cannot be done without Blender installed.

Both answers are now all nine. Hatch, pony, pickup and super were
lofted in the same Blender run that reproduces the other four **byte for
byte** — rebuilding `car-sedan.glb` from the committed `profiles.json`
returns a file whose glTF JSON and BIN chunk are identical to the one in
git, differing only in the exporter's own version string. That is what
made it safe to ship four shells nobody had seen before: the loft was
proved against a known-good file first.

Run `npm run check:blender` to see both lists and where they disagree;
it fails if a style is ever wired into `AUTHORED_SHELLS` without a
`car-{style}.glb` on disk, or if the fleet uses a style the profile
pipeline does not cover.

Whether a shipped shell is the *right* shape is a third question again,
and `tools/shots/shelldrift.mjs` is the one that answers it — see
"Keeping these in step with the cars" below.

## Keeping these in step with the cars

The GLBs are generated from `profiles.json`, which is extracted from
`src/game/cars.ts` — so they go stale the moment a silhouette changes
and nothing tells you. They HAVE been stale: the exporter threw on a
width written as `roofWidth(SEDAN_CABIN_W)` (a call, where it only knew
how to read a literal or a name), `npm run sync:models` stopped working,
and because the throw came before the Blender step the models simply
stayed as they were — thirteen days and a dozen shape changes behind the
cars. The shipped shells had a 50 mm body edge where the game had cut it
to 26 mm, and roofs 150 mm narrower than the cabins they sat on. Re-run
`npm run sync:models` after any change to a car's shape.

`tools/shots/shelldrift.mjs` is how you find out whether you did. It
builds each silhouette, reads the procedural shell's bounding box, waits
for the GLB to land on it, and reads it again — so it reports the gap
between the car the game positions everything against and the car it
actually draws. `models.ts` rejects anything past 10 mm
(`SHELL_FIT_TOL`) and keeps the procedural shell, so a stale GLB costs
you the authored geometry silently; this is what makes it audible. All
nine currently land `authored` at a worst single-face drift of 1 mm.
It needs `npm run dev` running.

The rig has the same problem one file over. `profiles.json` also carries
the `rig` block Blender dimensions the driver from, read out of
`src/game/rig.ts` by `scripts/lib/rig-literal.mjs` (the one reader; the
UE5 header generator uses it too). After ANY edit to `RIG`:

1. `node scripts/export-car-profiles.mjs` — always; sub-second, node
   only, and it regenerates every rig constant.
2. `python3 tools/blender/build_assets.py --out public/models --only driver`
   — only when a value `build_driver` reads changed (today that is
   `driver.wheelRadius`). This needs `bpy`. A partial rebuild merges its
   entry into `build.json`; it refuses if the manifest was built at a
   different quality.
3. Commit `profiles.json`, `driver.glb` and `build.json` together.

`npm run test:rigsync` compares all three copies against `rig.ts` with
no browser and goes red the moment one lapses — which it did twice
before the test existed, each time caught up only by an unrelated car
rebuild.

## Regenerating

```bash
pip install -r requirements-blender.txt          # Blender as a Python module, no GUI needed
npm run sync:models      # profiles.json from cars.ts → Blender → GLBs
```

Quality is a flag, not a rebuild: `--quality max` (shipped, ~593k
triangles across the seven files), `high` (roughly half), `draft` (fast,
for iterating on shapes). `--only cars,wheels,police,driver` narrows the build.

There is no `palm.glb` any more. The date palm — crown, leaflet
texture, trunk and bark — is built in `src/game/palm.ts` and guarded by
`npm run test:palms`: the GLB had no UV layer, so it could not carry a
leaflet texture, and swapping it in a few seconds into play left Green
Island and the plaza on a different crown from the corniche.

There is no `.blend` file: the models are *code*.
`scripts/export-car-profiles.mjs` extracts the side profiles from
`src/game/cars.ts` (the single source of truth for the silhouettes), and
`tools/blender/build_assets.py` lofts them with the same Catmull-Rom top
run and quarter-circle side bevel the runtime extrusion uses — matching
its sampling along the profile and far exceeding it across the width (28
bevel steps to the runtime's 5), which is what makes the authored shells
read smoother than the procedural ones.

Because the loft reproduces the runtime surface exactly (including the
outward bevel bulge the anchor tables were tuned against), every
procedural detail — pop-up headlight doors, tail garnish, wipers, aero —
still lands on the authored body. Commit the regenerated GLBs alongside
any profile change in `cars.ts`.

## Envelopes are a contract, not a suggestion

The wheel is modeled to the dimensions the procedural tire SECTION is
authored at: 0.36 m rolling radius, 0.26 m section width, 0.205 m bead,
0.2 m rotor. Those are `SECTION_R` and `SECTION_HALF_W` in `cars.ts`, and
they are not the size of the wheel the game runs.

The fitted wheel is `TIRE_RADIUS` × `TIRE_HALF_W` — currently 0.375 m and
0.1325 m (Demon Hunter's three-wheeler layout scales it per wheel: 0.86
at the nose and 1.4 at the rear, `TRIKE_FRONT_R` and `TRIKE_REAR_R`), because the fleet measured at a body-length-to-wheel-diameter
ratio of 8.05 where a real car sits between 6.5 and 7.1, and the wheels
read as castors. `models.ts` scales every authored wheel part by
`WHEEL_R_K` radially and `WHEEL_W_K` along the axle as it swaps it in, so
the GLB does not have to be rebuilt when the fitment changes and cannot
silently shrink the wheels back to the section's own size once it loads.

Keep modeling to the section's numbers. Ride height, wheel arches, brake
glow and skid marks are all positioned against the FITTED radius, so a
"nicer" tire 5 mm larger than the section would lift the car off its own
shadow just the same.

The wheel is authored once, for the right-hand side; `models.ts` mirrors
it for the left, winding and normals included. Scaling the mesh by -1
instead would reverse the direction the wheel appears to spin.

## What the game swaps, and what stays procedural

| Piece | Source |
| --- | --- |
| Body, Canopy, Roof shells; hero wheels; the driver; the patrol bar | **These GLBs** (geometry only) |
| Date palms (corniche, Green Island, plaza) | Procedural (`palm.ts`) — no GLB |
| Paint, glass, reflections, wheel finish | Game materials — the swap keeps each mesh's material, so resprays, bought wheel finishes and the live probe keep working |
| Lamps, trim, aero kit, underglow, stickers | Procedural (`cars.ts`) |
| Traffic cars and their wheels | Fully procedural — thirty background cars don't need the density |

## Node naming is the contract

`models.ts` matches meshes by name, lower-cased, against the tags the
game sets: `userData.shell` (`Body`, `Canopy`, `Roof`) and
`userData.wheelPart` (`Tire`, `Barrel`, `Alloy`, `Rotor`, `Lugs`).
Renaming a node in an export silently reverts that piece to procedural.

The exports carry no materials (`export_materials="NONE"`), and axes are
converted by the exporter so +Z is the car's nose in-game.

## UE5

The Unreal port builds its rigs from primitives (`GRNCarFactory`). These
same GLBs import cleanly into the editor via Interchange (File → Import)
when replacing those rigs with real meshes — the node names above are the
rig contract there too.

## Beauty renders of the catalogue

The showroom pictures in `press/renders/` are Blender renders of the
cars exactly as the game builds them — not of these shells alone, which
carry no materials. `npm run cars:export` boots the game and exports
every catalogue car (paint, kit, wheels, livery, lamps) as a GLB with
three's GLTFExporter into `press/renders/glb/` (ignored, ~12 MB a car);
`npm run cars:render` (`pip install -r requirements-blender.txt`, the same module the asset
build uses) imports each into a studio — dark glossy floor, key, fill,
rim, a long strip over the roof and a sodium kicker — and renders it
with Cycles at 2560x1440. `--preview` gives a 640x360 look in under a
minute; `--only <id,id>` picks cars. Both tools document their choices
at the top of the file.
