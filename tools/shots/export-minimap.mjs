// The game's road map (src/game/roadmap.ts) as data, for tools/blender/render_minimap.py.
//   node --experimental-strip-types --import ./tools/parity/ts-resolve.mjs tools/shots/export-minimap.mjs <out.json>
import { writeFileSync } from "node:fs";
const { Track } = await import("../../src/game/track.ts"); const { buildRoadMap } = await import("../../src/game/roadmap.ts");
const m = buildRoadMap(new Track()); writeFileSync(process.argv[2], JSON.stringify(m)); console.log(Object.keys(m).join(" "), m.points?.length ?? "", m.markers?.length ?? "");
