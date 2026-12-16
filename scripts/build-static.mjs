#!/usr/bin/env node
// The whole game and website as one static folder, packed for a server.
//
//   node scripts/build-static.mjs --out night-racers-web.tar.gz
//   node scripts/build-static.mjs --out x.tar.gz --api-base https://example.com/api \
//        --hub-ws wss://example.com/hub [--asset-base https://assets.example.com]
//
// Runs the same `output: export` build as build:mobile and build:steam
// (NEXT_OUTPUT=export next build -> out/) with the three public settings
// the browser needs: where the backend's REST API is, where the live
// cruise WebSocket is, and optionally a separate asset host. The defaults
// are the production VPS (docker-compose.backend.yml): Traefik sends
// /api and /hub on www.nightracergame.com to the hub, so the page, the
// API and the socket share one origin, and the game data (models, music,
// voices, effects, card images) ships inside the tarball and is served
// from that same origin.
//
// The asset base is given explicitly on purpose. cdn.ts defaults a
// production build to https://www.nightracergame.com/Nr, the Hostinger
// folder that npm run deploy:assets fills, so leaving it unset would make
// this build fetch its models from there and ignore the copies it carries.
// It must be an absolute URL (cdn.ts resolves anything else to ''), so it
// is the site's own origin: unpack at the web root and /models/... resolve.
//
// The car editor's route (src/app/api/dev) is development-only and is not
// a static page, which `output: export` refuses to build. It is moved
// aside for the build and put back afterwards, on success, on failure and
// on Ctrl-C.
//
// Writes the tarball, a file list and a SHA-256 beside it, and an
// INSTALL.txt inside it saying where it goes. Nothing is uploaded: the
// build box has no route to the server.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = resolve(arg("out", "night-racers-web.tar.gz"));
const API_BASE = arg("api-base", "https://www.nightracergame.com/api");
const HUB_WS = arg("hub-ws", "wss://www.nightracergame.com/hub");
const ASSET_BASE = arg("asset-base", "https://www.nightracergame.com");

const DEV_ROUTE = "src/app/api/dev";
const HOLD = ".static-build-hold";
let held = false;
const restore = () => {
  if (!held) return;
  held = false;
  renameSync(`${HOLD}/dev`, DEV_ROUTE);
  rmSync(HOLD, { recursive: true, force: true });
};
process.on("exit", restore);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { restore(); process.exit(130); });

if (existsSync(DEV_ROUTE)) {
  mkdirSync(HOLD, { recursive: true });
  renameSync(DEV_ROUTE, `${HOLD}/dev`);
  held = true;
}

const env = {
  ...process.env,
  NEXT_OUTPUT: "export",
  NEXT_PUBLIC_API_BASE: API_BASE,
  NEXT_PUBLIC_HUB_WS: HUB_WS,
  NEXT_PUBLIC_ASSET_BASE: ASSET_BASE,
};
rmSync("out", { recursive: true, force: true });
const b = spawnSync("npx", ["next", "build"], { stdio: "inherit", env });
restore();
if (b.status !== 0 || !existsSync("out/index.html")) {
  console.error("\nthe static build failed; nothing was packed");
  process.exit(b.status || 1);
}

const commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim();
writeFileSync(
  "out/INSTALL.txt",
  [
    "Night Racers, static web build",
    `commit ${commit}, built ${new Date().toISOString()}`,
    "",
    `API base   ${API_BASE}`,
    `Hub socket ${HUB_WS}`,
    `Assets     ${ASSET_BASE} (the folders models/, music/, voices/, sfx/, cars/ ... in this archive)`,
    "",
    "Unpack into the web root that serves the site's origin, so that",
    "/models/car-gtr.glb, /music/cruise.mp3 and so on resolve there:",
    "  tar -xzf night-racers-web.tar.gz -C /path/to/webroot",
    "The server needs clean URLs: /race must serve race.html, /places/kuwait-towers",
    "must serve places/kuwait-towers.html (nginx: try_files $uri $uri.html $uri/ =404).",
    "The hub and its database are a separate deploy (server/README.md, 'On the VPS'):",
    "  docker compose -f server/docker-compose.backend.yml up -d --build",
    "Behind Traefik, /api and /hub go to the hub; everything else is these files.",
    "",
  ].join("\n"),
);
mkdirSync(dirname(OUT), { recursive: true });
// The car asset manager is a development page: its API is not in this
// build, so it would only be a broken screen on the public site.
for (const f of ["out/dev", "out/dev.html", "out/dev.txt"]) rmSync(f, { recursive: true, force: true });
const t = spawnSync("tar", ["-czf", OUT, "-C", "out", "."], { stdio: "inherit" });
if (t.status !== 0) process.exit(t.status || 1);
const sha = createHash("sha256").update(readFileSync(OUT)).digest("hex");
writeFileSync(`${OUT}.sha256`, `${sha}  ${OUT.split("/").pop()}\n`);
const list = spawnSync("tar", ["-tzf", OUT], { encoding: "utf8" }).stdout.trim().split("\n");
writeFileSync(`${OUT}.files.txt`, list.join("\n") + "\n");
console.log(`\nwrote ${OUT}\n  ${list.length} entries, sha256 ${sha.slice(0, 16)}…`);
