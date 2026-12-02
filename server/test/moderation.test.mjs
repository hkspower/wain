import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { openDb, migrate } from "../backend/db.mjs";
import { newPublicId, newToken, hashToken } from "../backend/http.mjs";
import { submitTime } from "../backend/social.mjs";
import { listHeld, releaseHeld, purgeEntry, purgeAccount, ban, unban } from "../backend/moderation.mjs";

let db;
before(async () => { db = await openDb({ pglite: true }); await migrate(db); });
after(async () => { await db.close(); });

async function acct(name) {
  const pid = newPublicId();
  const { rows } = await db.query("INSERT INTO accounts(public_id, display_name) VALUES ($1,$2) RETURNING id", [pid, name]);
  await db.query("INSERT INTO garage_cars(account_id, car_id) VALUES ($1, 'wain-special')", [rows[0].id]);
  await db.query("INSERT INTO auth_tokens(token_hash, account_id) VALUES ($1,$2)", [hashToken(newToken()), rows[0].id]);
  return { id: rows[0].id, pid };
}

test("held outliers can be listed, released and purged; bans revoke tokens", async () => {
  const fair = await acct("Fair");
  const fast = await acct("Fast");
  await db.tx((q) => submitTime(q, { accountId: fair.id, board: "gulf:race", timeMs: 90000, carId: "wain-special" }));
  const r = await db.tx((q) => submitTime(q, { accountId: fast.id, board: "gulf:race", timeMs: 40000, carId: "wain-special" }));
  assert.equal(r.held, true);
  assert.deepEqual((await listHeld(db)).map((x) => x.public_id), [fast.pid]);
  assert.equal(await releaseHeld(db, "gulf:race", fast.pid), 1);
  assert.equal((await listHeld(db)).length, 0);
  assert.equal(await purgeEntry(db, "gulf:race", fast.pid), 1);
  assert.equal(await purgeAccount(db, fair.pid), 1);
  await ban(db, fast.pid);
  const t = await db.query("SELECT count(*)::int AS n FROM auth_tokens WHERE account_id = $1 AND revoked_at IS NULL", [fast.id]);
  assert.equal(t.rows[0].n, 0);
  await unban(db, fast.pid);
  await assert.rejects(() => ban(db, "no-such-id"), /no such account/);
  await assert.rejects(() => purgeEntry(db, "BAD;", fast.pid), /board is invalid/);
});
