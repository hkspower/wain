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
 * Both take the files to send, wain.zip when none is named. One receiver can be
 * made for two, and takes them in that order, as many hours apart as it needs:
 *
 *   node scripts/vps/put-live.mjs compose first.zip wain.zip > receiver.yml
 *   node scripts/vps/put-live.mjs send first.zip
 *   node scripts/vps/put-live.mjs send
 *
 * That is for a change that has to be live before the build that needs it: the
 * two agents read their guide from the site, and had to have read the new one
 * before the build that switched them on. A small zip holds the changed files
 * alone; the deployer copies over what is there and deletes nothing.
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
const NOTE = join(tmpdir(), "wain-put-live.json"); // the key: never in the repository
const PART = 1 << 20;
const [what, ...rest] = process.argv.slice(2);
const base = rest.find((a) => a.startsWith("http")) ?? "https://www.wainkw.com";
const named = rest.filter((a) => a.endsWith(".zip"));
const files = (named.length ? named : [join(HERE, "../../wain.zip")]).map((path) => {
  const bytes = readFileSync(path);
  return { path, bytes, sha: createHash("sha256").update(bytes).digest("hex"), parts: Math.ceil(bytes.length / PART) };
});

if (what === "compose") {
  const key = randomBytes(20).toString("hex");
  writeFileSync(NOTE, JSON.stringify({ key, want: files.map((f) => f.sha) }), { mode: 0o600 });
  // `$` is the compose file's own sign for a variable; the receiver has none.
  const code = readFileSync(join(HERE, "receiver.py"), "utf8").replace(/^#.*\n/gm, "").trimEnd();
  if (code.includes("$")) throw new Error("receiver.py holds a $, which the compose file would read as a variable");
  const yml = `services:
  receive:
    image: python:3.12-alpine
    restart: "no"
    command:
    - python3
    - -c
    - |
${code.replace(/^(?=.)/gm, "      ")}
    environment:
      WANT: "${files.map((f) => `${f.sha}:${f.parts}`).join(" ")}"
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
    external: true`;
  // The server's own limit on a project's file.
  if (yml.length >= 8192) throw new Error(`the receiver's file is ${yml.length} characters, and the server takes 8192`);
  console.log(yml);
} else if (what === "send") {
  const { key, want } = JSON.parse(readFileSync(NOTE, "utf8"));
  const [{ path, bytes, sha, parts }] = files;
  if (!want.includes(sha)) throw new Error(`${path} has changed since the receiver was made: make it again`);
  // curl, which knows this machine's proxy and its certificates.
  const curl = (...args) => execFileSync("curl", ["-sS", "-m", "120", ...args], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
  const said = (...args) => curl(...args).toString("utf8").trim();
  const to = `${base}/${key}/`;
  const ready = said(to);
  if (!ready.startsWith("ready")) throw new Error(`the receiver is not ready: ${ready || "no answer"}`);
  if (!ready.startsWith(`ready ${sha} `)) throw new Error("the receiver is waiting for the other file");
  const dir = mkdtempSync(join(tmpdir(), "wain-parts-"));
  for (let i = 0; i < parts; i++) {
    const file = join(dir, String(i));
    writeFileSync(file, bytes.subarray(i * PART, (i + 1) * PART));
    if (said("--retry", "2", "-T", file, `${to}${i}`) !== `part ${i}`) throw new Error(`part ${i} did not arrive`);
  }
  const end = said("-X", "PUT", "--data-binary", "", `${to}deliver`);
  console.log(end);
  if (end !== "delivered") process.exit(1);

  // A whole build is live when its own stamp is. A few files have no stamp, so
  // each one is read back and compared. (The server answers no dotfile.)
  const unzip = (...args) => execFileSync("unzip", args, { maxBuffer: 1 << 28 });
  const inside = unzip("-Z1", path).toString("utf8").split("\n").filter((n) => n && !n.endsWith("/"));
  const stamped = inside.includes("build.json");
  const digest = stamped && JSON.parse(unzip("-p", path, "build.json")).digest;
  const live = () => {
    try {
      if (stamped) return JSON.parse(said("-m", "15", `${base}/build.json`)).digest === digest;
      return inside.filter((n) => !/(^|\/)\./.test(n)).every((n) => curl("-f", "-m", "15", `${base}/${n}`).equals(unzip("-p", path, n)));
    } catch { return false; } // restarting
  };
  for (let i = 0; i < 40; i++) {
    if (live()) {
      console.log(`live: ${stamped ? digest : inside.join(", ")}. ${want.at(-1) === sha ? "Delete the receiver's project now." : "The receiver waits for the next file."}`);
      process.exit(0);
    }
    execFileSync("sleep", ["6"]);
  }
  console.log("delivered, but the live site has not changed after four minutes: read /srv/deploy/deploy.log");
  process.exit(1);
} else {
  console.log("node scripts/vps/put-live.mjs compose | send   [first.zip] [wain.zip]");
  process.exit(1);
}
