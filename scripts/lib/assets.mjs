// Where every asset in this repository lives, and which kind it is.
//
// WHY THIS FILE EXISTS
//
// There were two lists and neither was right.
//
// press/README.md opened with "Everything the game has to show for
// itself, in four folders" and named four. There are twenty-seven. That
// is the exact failure the project-structure map already had once — it
// described the place-directory site while a whole racing game grew
// beside it — and check-structure.mjs says why it matters in its own
// comment: a map nobody maintains is worse than no map, because it is
// believed.
//
// The other list was .gitignore, which had grown twenty-odd hand-written
// `/press/xxx/` entries, each with its own paragraph explaining that the
// thing it names is regenerated on demand. That list was more accurate
// than the README and still not complete, and nothing compared the two.
//
// So: one declaration. Every asset family, where it is, what writes it,
// what it is for, and — the question that actually decides everything
// else — whether it is KEPT or SCRATCH.
//
// KEPT vs SCRATCH
//
//   kept     A deliverable. Committed, and expected to be: something
//            outside this repository refers to it, or it exists to be
//            diffed against its own past. Every file in the directory
//            must be tracked.
//   scratch  Instrument output. A tool wrote it to answer a question,
//            the ANSWER was the number it printed, and the pictures are
//            what it looked at. Regenerated on demand, ignored, and no
//            file in it may be tracked.
//
// A family can also be `split`, where the deliverable and the working
// files live in one directory because they are the same shot at two
// fidelities — the encoded film beside the 336 JPEGs it was made from,
// the 4K rig stills beside the lossless PNGs they were compressed out
// of. Those declare what is kept, and everything else in them is
// scratch.

/** @typedef {"kept" | "scratch" | "split"} AssetKind */

/**
 * Every asset directory in the repository.
 *
 * `by` names the script that writes it, so a family whose producer has
 * been deleted is visible as a family nobody can rebuild. `—` means it
 * was made by hand and there is nothing to run.
 */
export const ASSETS = [
  // ---- Shipped to the browser. All of it is loaded at runtime, all of
  // it must be committed, and none of it is optional in the sense the
  // press kit is.
  // public/audio and public/images are grouping folders: the sounds and
  // the pictures that ship, each kind in its own folder below. They are
  // declared as families themselves because check:assets wants every
  // folder at the top of public/ declared, and the folders inside are
  // declared as families of their own so each keeps its producer.
  { path: "public/audio", kind: "kept", ships: true, by: "tools/audio/loudness.mjs",
    what: "The shipped sound, one folder per kind (music, sfx, voices, radio), and loudness.json: the measured loudness and true peak of every sound, which src/game/loudness.ts turns into a gain at load." },
  { path: "public/images", kind: "kept", ships: true, by: "—",
    what: "The shipped pictures, one folder per kind (cars, parts, shots, og, brand)." },
  { path: "public/images/cars", kind: "kept", ships: true, by: "tools/shots/cardthumbs.mjs",
    what: "Shop card thumbnails, one per car, derived from the press renders." },
  { path: "public/images/shots", kind: "kept", ships: true, by: "—",
    what: "Icons, the manifest and the install art the browser asks for." },
  { path: "public/icons", kind: "kept", ships: true, by: "—",
    what: "The 192 and 512 px app icons the web manifest (src/app/manifest.ts) names." },
  { path: "public/models", kind: "kept", ships: true, by: "scripts/export-car-profiles.mjs",
    what: "Blender-authored shells, wheels, the patrol bar and the driver, plus build.json." },
  { path: "public/audio/music", kind: "kept", ships: true, by: "scripts/generate-music.mjs",
    what: "The station beds the radio plays." },
  { path: "public/audio/radio", kind: "kept", ships: true, by: "—",
    what: "Station idents." },
  { path: "public/audio/sfx", kind: "kept", ships: true, by: "tools/elevenlabs/generate-sfx.mjs",
    what: "Sampled effects and the manifest naming them. See sfx.ts: the manifest maps a NAME to a FILE and they are not the same string." },
  { path: "public/textures", kind: "kept", ships: true, by: "—",
    what: "The few bitmaps the world does not draw on a canvas." },
  { path: "public/audio/voices", kind: "kept", ships: true, by: "scripts/generate-voices.mjs",
    what: "Rival voice lines and their manifest." },

  // ---- The press kit. Committed, never shipped, referenced from
  // outside the repo or kept to be diffed against its own past.
  { path: "press/cars", kind: "kept", by: "tools/shots/cars.mjs",
    what: "A press render of every car on the menu's own turntable." },
  { path: "press/logo", kind: "kept", by: "press/logo/render.mjs",
    what: "The identity: both marks and the poster plate, with the faces they need vendored beside them." },
  { path: "press/shots", kind: "kept", by: "tools/shots/capture.mjs",
    what: "Reference stills of the game in known states, kept to be compared against their own history." },
  { path: "press/sampler", kind: "kept", by: "tools/shots/sampler.mjs",
    what: "One sheet of the game: the in-game stills, the menus and all 17 cars, built from the stills in the folders above." },
  { path: "press/social", kind: "kept", by: "—",
    what: "Share cards." },
  { path: "press/stories", kind: "kept", by: "scripts/story-cards.mjs",
    what: "The story cards and the page that lays them out." },
  { path: "press/map", kind: "kept", by: "—", what: "The circuit, drawn." },
  { path: "press/flags", kind: "kept", by: "tools/shots/flags.mjs",
    what: "The flag decal, at the size it is worn." },
  { path: "press/infographic", kind: "kept", by: "tools/fleet_scan.py",
    what: "Every car scanned into one file for the fleet infographic: the showroom numbers, the engine, the GLB measured, the renders; and the verified card copy." },
  { path: "press/renders/max", kind: "kept", by: "tools/max/finish_render.py",
    what: "Every car's 3ds Max render pack, rendered at full size and graded (finish_render.py --publish): hero, side and rear per car, a contact sheet per shot, the turntables." },
  { path: "press/police", kind: "kept", by: "tools/shots/police.mjs",
    what: "The patrol cars as the game builds them: saloon and SUV, quarter, side, far side and tail." },
  { path: "press/data", kind: "kept", by: "tools/game-data.mjs",
    what: "The game's numbers in one JSON: cars, rivals and engines, for charts." },

  // ---- Measurements that were worth keeping. Each of these is a
  // before-and-after or a reference plate that a comment somewhere
  // cites; they are small, and deleting them would orphan the argument.
  { path: "press/blur", kind: "kept", by: "tools/shots/nightlook.mjs", what: "Building blur, before and after." },
  { path: "press/sharp", kind: "kept", by: "tools/shots/sharpness.mjs", what: "Edge sharpness at each resolution step." },
  { path: "press/paint", kind: "kept", by: "tools/shots/paint.mjs", what: "Paint under the street lights, per finish." },
  { path: "press/shadow", kind: "kept", by: "tools/shots/shadows.mjs", what: "The contact shadow, close up." },
  { path: "press/menus", kind: "kept", by: "tools/shots/menus.mjs", what: "Every menu at the sizes the gutters check." },
  { path: "press/stripe", kind: "kept", by: "—", what: "The full-length side graphic on each silhouette." },
  { path: "press/texels", kind: "kept", by: "tools/shots/texels.mjs", what: "Decal density, magnified." },
  { path: "press/type", kind: "kept", by: "tools/shots/type.mjs", what: "The HUD's numerals, held still." },
  { path: "press/volume", kind: "kept", by: "tools/shots/volume.mjs", what: "The car's own silhouette against the light." },
  { path: "press/audio", kind: "kept", by: "tools/shots/audioglitch.mjs", what: "The glitch report, as a file." },
  { path: "press/tach", kind: "kept", by: "tools/shots/tach.mjs",
    what: "Both rev counter faces — the road dial and the race cluster — drawn by the running game." },
  { path: "press/tunnel", kind: "kept", by: "tools/shots/tunnel.mjs",
    what: "The Second Ring underpass, four stations through it." },
  { path: "press/sky", kind: "kept", by: "tools/shots/sky.mjs",
    what: "The night sky from the coast leg: the chase camera's strip of it, and the same camera pitched up." },
  { path: "press/tails", kind: "kept", by: "tests/tailfit.mjs",
    what: "Every silhouette from behind, with the lamps fitted to the panel." },
  { path: "press/intro", kind: "kept", by: "tools/shots/intro.mjs",
    what: "The menu's race, at the moment your car leads and the moment it is chased." },
  { path: "press/menu", kind: "kept", by: "—",
    what: "The title block, at the two widths the strapline solves its tracking for." },

  // ---- Split: the deliverable and the working files share a folder
  // because they are the same shot at two fidelities.
  { path: "press/film", kind: "split", by: "tools/shots/exportfilm.mjs",
    // Two encodings and a poster, not one: the .webm is what a browser
    // that will not take H.264 plays, and dropping it from this list is
    // what the check caught the first time it ran.
    keep: ["*.mp4", "*.webm", "t*.png", "versus-poster.png"],
    what: "The pre-race film, both encodings, and its poster frames. The 336 JPEGs it was made from are not the artefact." },
  { path: "press/ik", kind: "split", by: "tools/shots/ik4k.mjs",
    keep: ["*.jpg", "*.json", "*.md"],
    what: "The rig at 4K. The JPEGs are the deliverable; the lossless PNGs beside them are 13 MB each." },
  { path: "press/trailer", kind: "split", by: "tools/shots/trailer.mjs",
    keep: ["narration-ar.mp3"],
    what: "The trailer's Arabic narration take. The PNG frames, the lossless master and the MP4 are rebuilt by the tool and gigabytes between them." },
  { path: "press/renders", kind: "split", by: "tools/blender/render_cars.py",
    keep: ["*.png", "cars.json", "contact-sheet.jpg", "headlights/*.glb"],
    what: "Studio renders of every catalogue car, exported from the game by tools/shots/export-cars.mjs and rendered in Cycles. The headlight GLBs under headlights/ are kept, since the engines load them; parts/ (every car split into its parts by tools/blender/export_parts.py) is scratch like glb/; the other GLBs beside them are 160 MB of scratch, and renders.json is a timing log." },
  { path: "press/unity", kind: "split", optional: true, by: "tools/unity/render-cars.sh",
    keep: ["*.png", "contact-sheet.jpg", "unity.json"],
    what: "The same cars in a Unity (URP) studio, run on a machine with Unity 6; unity.log beside them is scratch." },

  // ---- Scratch. A tool wrote it to answer a question, and the answer
  // was the number it printed.
  { path: "press/max", kind: "scratch", optional: true, by: "tools/max/export_for_max.py", what: "The car shells as FBX for 3ds Max, with the envelope and a whole car for reference." },
  { path: "press/views", kind: "scratch", by: "tools/shots/car-views.mjs", what: "Car elevations, rendered on demand." },
  { path: "press/export", kind: "scratch", optional: true, by: "tools/export-media.mjs", what: "Copies of every deliverable, indexed and zipped for handing over." },
  { path: "press/decals", kind: "scratch", by: "tools/shots/decals.mjs", what: "Decal artwork, dumped to look at." },
  { path: "press/hud", kind: "scratch", by: "tools/shots/hudtype.mjs", what: "The per-run HUD type report; viewport-dependent." },
  { path: "press/sparks", kind: "scratch", optional: true, by: "tools/shots/sparks.mjs", what: "One scrape, held still. The TABLE is the artefact — what the shower covers, what it casts, and how round it reads." },
  { path: "press/smoke", kind: "scratch", optional: true, by: "tools/shots/smoke.mjs", what: "One drift, held still: what the plume covers, how bright, and what it veils." },

  // ---- Scratch that is not on disk in this checkout.
  //
  // These are ignored and declared but absent, and that is the normal
  // state for most of them: the directory appears the first time its
  // tool runs and nobody has run it here. `optional` is what stops the
  // map calling them phantoms — the alternative was deleting nine
  // .gitignore entries that are doing exactly their job, which would
  // have been a tidy-up that reintroduced the bug.
  { path: "press/dark", kind: "scratch", optional: true, by: "tools/shots/dark.mjs", what: "Dark-area scan frames." },
  { path: "press/palms", kind: "scratch", optional: true, by: "tools/shots/palms.mjs", what: "One corniche palm at noon, in the afternoon and at night." },
  { path: "press/edges", kind: "scratch", optional: true, by: "tools/shots/edges.mjs", what: "Edge-quality frames." },
  { path: "press/framing", kind: "scratch", optional: true, by: "tools/shots/framing.mjs", what: "Framing frames at each window size." },
  { path: "press/tint", kind: "scratch", optional: true, by: "tools/shots/tint.mjs", what: "Fifteen captures of one car at fifteen darknesses; the TABLE is the artefact." },
  { path: "press/station", kind: "scratch", optional: true, by: "tools/shots/capture.mjs", what: "Petrol station shots." },
  // Five whose producer could not be found by name. The ignore entries
  // are older than the tools that were once behind them; they stay
  // because an ignore for a directory nobody writes costs nothing and
  // deleting one that something DOES write costs a committed folder of
  // screenshots. Flagged here rather than quietly kept, so the next
  // person can decide with the fact in front of them.
  { path: "press/clock", kind: "scratch", optional: true, by: "—", what: "Clock screenshots. No producer found by name." },
  { path: "press/areas", kind: "scratch", optional: true, by: "—", what: "Area-guide plates. No producer found by name." },
  { path: "press/plants", kind: "scratch", optional: true, by: "—", what: "Roadside planting frames. No producer found by name." },
  { path: "press/limiter", kind: "scratch", optional: true, by: "—", what: "Rev-limiter alert frames. No producer found by name." },

  // ---- Unmapped families found by the structure check.
  { path: "press/highlights", kind: "kept", by: "tools/shots/highlights.mjs",
    what: "The highlight frames the game's press copy is written against." },
  { path: "press/rear", kind: "kept", by: "—",
    what: "Rear-end studio frames, committed as the reference for the tail-light work." },
  { path: "press/unreal", kind: "kept", by: "—",
    what: "Unreal-side reference frames the Blender comparison sheet reads." },
  { path: "press/darkbuildings", kind: "scratch", optional: true, by: "tools/shots/darkbuildings.mjs",
    what: "Facing-aware dark-building scan frames." },
  { path: "public/images/brand", kind: "kept", ships: true, by: "—",
    what: "The Almuhallab Code logos the startup splash and the site use." },
  { path: "public/images/og", kind: "kept", ships: true, by: "—",
    what: "The social-share card image." },
  { path: "public/images/parts", kind: "kept", ships: true, by: "tools/shots/parts.mjs",
    what: "Shop part thumbnails, one webp per part view." },
];

/** The families that reach a player's browser. */
export const SHIPPED = ASSETS.filter((a) => a.ships);

/** Look one up by path. */
export function assetAt(path) {
  return ASSETS.find((a) => a.path === path) ?? null;
}
