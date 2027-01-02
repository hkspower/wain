#!/usr/bin/env node
/**
 * Put wain.zip on the live site from a machine whose only way to the server is
 * https (docs/vps.md):
 *
 *   npm run release
 *   node scripts/vps/put-live.mjs compose > receiver.yml    the one-time receiver
 *       → the owner's yes, then `vps_docker_create` with that file as a project
 *         of its own (wain-receive-<date>)
 *   node scripts/vps/put-live.mjs send                      the file, and the wait
 *       → `vps_docker_delete` the project
 *
 * The receiver (receiver.py) answers on a secret path of www.wainkw.com, made new
 * each time, and takes nothing but the bytes whose sha256 it was given. The
 * deployer does the rest: it keeps a snapshot, and an empty `rollback-wain` in
 * its inbox puts that back.
 *
 * Written 2 January 2027. Dropbox takes no file from a session, the archive does
 * not go through GitHub, and port 22 does not answer from here.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ZIP = join(HERE, "../../wain.zip");
const NOTE = join(tmpdir(), "wain-put-live.json"); // the key: never in the repository
const PART = 1 << 20;
const zip = readFileSync(ZIP);
const sha = createHash("sha256").update(zip).digest("hex");
const parts = Math.ceil(zip.length / PART);
const [what, base = "https://www.wainkw.com"] = process.argv.slice(2);

if (what === "compose") {
  const key = randomBytes(20).toString("hex");
  writeFileSync(NOTE, JSON.stringify({ key, sha }), { mode: 0o600 });
  // `$` is the compose file's own sign for a variable; the receiver has none.
  const code = readFileSync(join(HERE, "receiver.py"), "utf8").replace(/^#.*\n/gm, "").trimEnd();
  if (code.includes("$")) throw new Error("receiver.py holds a $, which the compose file would read as a variable");
  console.log(`services:
  receive:
    image: python:3.12-alpine
    restart: "no"
    command:
    - python3
    - -c
    - |
${code.replace(/^(?=.)/gm, "      ")}
    environment:
      WANT: "${sha}"
      PARTS: "${parts}"
      KEY: "${key}"
    volumes:
    - /srv/deploy/inbox:/inbox
    networks: [apache_default]
    labels:
    - traefik.enable=true
    - traefik.docker.network=apache_default
    - traefik.http.services.wain-receive.loadbalancer.server.port=8080
    - traefik.http.routers.wain-receive.rule=Host(\`www.wainkw.com\`) && PathPrefix(\`/${key}/\`)
    - traefik.http.routers.wain-receive.priority=9000
    - traefik.http.routers.wain-receive.entrypoints=websecure
    - traefik.http.routers.wain-receive.tls.certresolver=letsencrypt
    - traefik.http.routers.wain-receive.service=wain-receive
networks:
  apache_default:
    external: true`);
} else if (what === "send") {
  const note = JSON.parse(readFileSync(NOTE, "utf8"));
  if (note.sha !== sha) throw new Error("wain.zip has changed since the receiver was made: make it again");
  // curl, which knows this machine's proxy and its certificates.
  const curl = (...args) => execFileSync("curl", ["-sS", "-m", "120", ...args], { encoding: "utf8" }).trim();
  const to = `${base}/${note.key}/`;
  const ready = curl(to);
  if (!ready.startsWith("ready")) throw new Error("the receiver does not answer yet");
  const dir = mkdtempSync(join(tmpdir(), "wain-parts-"));
  for (let i = 0; i < parts; i++) {
    const file = join(dir, String(i));
    writeFileSync(file, zip.subarray(i * PART, (i + 1) * PART));
    if (curl("--retry", "2", "-T", file, `${to}${i}`) !== `part ${i}`) throw new Error(`part ${i} did not arrive`);
  }
  const said = curl("-X", "PUT", "--data-binary", "", `${to}deliver`);
  console.log(said);
  if (said !== "delivered") process.exit(1);
  const { digest } = JSON.parse(execFileSync("unzip", ["-p", ZIP, "build.json"], { encoding: "utf8" }));
  for (let i = 0; i < 40; i++) {
    const live = (() => { try { return JSON.parse(curl("-m", "15", `${base}/build.json`)).digest; } catch { return "(restarting)"; } })();
    if (live === digest) { console.log(`live: ${digest}. Delete the receiver's project now.`); process.exit(0); }
    execFileSync("sleep", ["6"]);
  }
  console.log("delivered, but the live site has not changed after four minutes: read /srv/deploy/deploy.log");
  process.exit(1);
} else {
  console.log("node scripts/vps/put-live.mjs compose | send");
  process.exit(1);
}
