#!/usr/bin/env node
/**
 * lib/agent-health.ts — which refusals switch the agents off on this device:
 *   node tests/agent-health.test.mjs
 *
 * One test, isQuotaRefusal, decides it for both the call (which reads the
 * widget's error block) and the typed chat (which reads the socket's close
 * reason), so they cannot disagree. What it must recognise is whatever the
 * server says when the account cannot take a call — and the server has said
 * it two ways.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
import { makeCheck } from "./harness/check.mjs";
const { ok, fails, counts } = makeCheck();

// An agent build, so the availability checks have agents to answer for. Read
// by wain-ai.ts when the bundle below is loaded, as the export reads them.
process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID = "agent_test_0123456789";
process.env.NEXT_PUBLIC_ELEVENLABS_SALEM_AGENT_ID = "agent_test_salem_987654";

const tmp = mkdtempSync(join(tmpdir(), "wain-agent-health-"));
const entry = join(tmp, "entry.ts");
writeFileSync(entry, `export * from ${JSON.stringify(join(ROOT, "src/lib/agent-health.ts"))};\n`);
const bundle = join(tmp, "entry.mjs");
execSync(
  `npx -y esbuild ${JSON.stringify(entry)} --bundle --format=esm --platform=node ` +
    `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(bundle)} --log-level=error`,
  { cwd: ROOT, stdio: "pipe" }
);

/** A Storage double: a Map. agent-health reads `localStorage` as a global. */
const m = new Map();
globalThis.localStorage = {
  getItem: (k) => (m.has(k) ? m.get(k) : null),
  setItem: (k, v) => void m.set(k, String(v)),
  removeItem: (k) => void m.delete(k),
};
const health = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });
const { isQuotaRefusal, markAgentUnavailable, agentAvailable, salemLineAvailable, AGENT_OFF_FOR_MS } = health;

console.log("\n── the refusal for credits, as the server first said it ──");
for (const text of [
  "[quota_exceeded] You've run out of credits. Add credits or upgrade your plan to start a new conversation.",
  "You've run out of credits",
  "insufficient_credits",
  "Insufficient credits",
]) {
  ok(`«${text.slice(0, 48)}» is the account`, isQuotaRefusal(text));
}

console.log("\n── the refusal of 2 December: «not available» at the door ──");
/*
 * Two real sessions on the live site, at about 11:22 UTC on 2 December, were
 * refused at start with code 3000, call_initialization_error, and this reason:
 * conv_1901m8v7vfcbfab91h815zr7dbfx (her widget) and
 * conv_3501m8v7tv82e269ky7yphxwacy6 (his typed chat). The check did not know
 * it, so her calls did not fall back to the free one and his chat marked only
 * his own line.
 */
const NOT_AVAILABLE = "The AI agent you are trying to reach is not available.";
ok("the reason, exactly as the server sends it, is the account", isQuotaRefusal(NOT_AVAILABLE));
ok("in another case too", isQuotaRefusal(NOT_AVAILABLE.toUpperCase()) && isQuotaRefusal(NOT_AVAILABLE.toLowerCase()));
// Where the call reads it: the widget's error block, its own «an error
// happened» first. Where the chat reads it: the close event, as JSON.
ok("inside the widget's error block, after its own words", isQuotaRefusal(`حدث خطأ ${NOT_AVAILABLE}`));
ok("inside a close event read as JSON", isQuotaRefusal(JSON.stringify({ code: 3000, reason: NOT_AVAILABLE })));
ok("and without its full stop", isQuotaRefusal(NOT_AVAILABLE.slice(0, -1)));

console.log("\n── and nothing else is ──");
for (const text of [
  "",
  "Connection closed unexpectedly before session could be established.",
  "The connection was closed by the server.",
  "max_duration_exceeded",
  "Encountered websocket error",
  // Close, but not the sentence: a line that is merely busy is not the account.
  "The AI agent you are trying to reach is busy.",
  "agent not available",
  "الخدمة مو متاحة الحين — اتصل مرة ثانية وأجاوبك من دليل وين.",
]) {
  ok(`«${text.slice(0, 48) || "(empty)"}» is not the account`, !isQuotaRefusal(text));
}

console.log("\n── what it switches off, and for how long ──");
{
  const T = 1_800_000_000_000;
  ok("control: with no refusal, the agent is tried", agentAvailable(T) && salemLineAvailable(T));
  if (isQuotaRefusal(NOT_AVAILABLE)) markAgentUnavailable(T);
  ok("the refusal of 2 December switches both agents off on this device", !agentAvailable(T + 1000) && !salemLineAvailable(T + 1000));
  ok("under the key the next page reads", m.get("wain:agent-off") === String(T), String(m.get("wain:agent-off")));
  ok("for a quarter of an hour, then the agent is tried again", agentAvailable(T + AGENT_OFF_FOR_MS + 1));
}

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
if (fails.length) console.log(`FAILED: ${fails.join(" | ")}`);
process.exit(fails.length ? 1 : 0);
