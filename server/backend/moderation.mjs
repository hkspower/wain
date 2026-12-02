// Operator moderation for the persistent backend: ban / unban an account,
// list held (outlier) leaderboard times, release them, purge a board entry
// or every entry of an account. No HTTP surface on purpose: it is run by an
// operator inside the hub container, where DATABASE_URL already points at
// the database:
//
//   docker compose -f server/docker-compose.backend.yml exec hub \
//     node server/backend/moderation.mjs <command> [args]
//
//   held [board]                 list held times (newest first)
//   release <board> <publicId>   make a held time public
//   purge <board> <publicId>     delete one leaderboard entry
//   purge-account <publicId>     delete every leaderboard entry of an account
//   ban <publicId> [reason]      ban: tokens stop working, hidden from boards
//   unban <publicId>
//
// Accounts are addressed by public_id (what clients see), never by email.

import { pathToFileURL } from "node:url";
import { openDb, migrate } from "./db.mjs";
import { BOARD_RE } from "./social.mjs";

const PUBLIC_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

function need(re, x, what) {
  if (typeof x !== "string" || !re.test(x)) throw new Error(`${what} is invalid`);
  return x;
}

async function accountId(db, publicId) {
  need(PUBLIC_ID_RE, publicId, "publicId");
  const { rows } = await db.query("SELECT id FROM accounts WHERE public_id = $1", [publicId]);
  if (!rows[0]) throw new Error("no such account");
  return rows[0].id;
}

export async function listHeld(db, board) {
  if (board !== undefined) need(BOARD_RE, board, "board");
  const { rows } = await db.query(
    `SELECT l.board, a.public_id, a.display_name, l.time_ms, l.car_id, l.set_at
       FROM leaderboard l JOIN accounts a ON a.id = l.account_id
      WHERE l.held AND ($1::text IS NULL OR l.board = $1)
      ORDER BY l.set_at DESC LIMIT 200`,
    [board ?? null]
  );
  return rows;
}

export async function releaseHeld(db, board, publicId) {
  need(BOARD_RE, board, "board");
  const id = await accountId(db, publicId);
  const r = await db.query("UPDATE leaderboard SET held = false WHERE board = $1 AND account_id = $2 AND held", [board, id]);
  return r.rowCount ?? 0;
}

export async function purgeEntry(db, board, publicId) {
  need(BOARD_RE, board, "board");
  const id = await accountId(db, publicId);
  const r = await db.query("DELETE FROM leaderboard WHERE board = $1 AND account_id = $2", [board, id]);
  return r.rowCount ?? 0;
}

export async function purgeAccount(db, publicId) {
  const id = await accountId(db, publicId);
  return db.tx(async (q) => {
    const l = await q.query("DELETE FROM leaderboard WHERE account_id = $1", [id]);
    await q.query("DELETE FROM battle_wins WHERE account_id = $1", [id]);
    return l.rowCount ?? 0;
  });
}

export async function ban(db, publicId) {
  const id = await accountId(db, publicId);
  return db.tx(async (q) => {
    await q.query("UPDATE accounts SET banned_at = COALESCE(banned_at, now()) WHERE id = $1", [id]);
    await q.query("UPDATE auth_tokens SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL", [id]);
    return true;
  });
}

export async function unban(db, publicId) {
  const id = await accountId(db, publicId);
  await db.query("UPDATE accounts SET banned_at = NULL WHERE id = $1", [id]);
  return true;
}

async function main(argv) {
  const [cmd, a, b] = argv;
  const db = await openDb();
  try {
    await migrate(db);
    let out;
    switch (cmd) {
      case "held": out = await listHeld(db, a); break;
      case "release": out = { released: await releaseHeld(db, a, b) }; break;
      case "purge": out = { deleted: await purgeEntry(db, a, b) }; break;
      case "purge-account": out = { deleted: await purgeAccount(db, a) }; break;
      case "ban": out = { banned: await ban(db, a) }; break;
      case "unban": out = { unbanned: await unban(db, a) }; break;
      default:
        console.error("usage: moderation.mjs held [board] | release <board> <publicId> | purge <board> <publicId> | purge-account <publicId> | ban <publicId> | unban <publicId>");
        process.exitCode = 2;
        return;
    }
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await db.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`moderation: ${e.message}`);
    process.exitCode = 1;
  });
}
