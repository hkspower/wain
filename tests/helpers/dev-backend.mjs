// The backend on its own, for tests of the sign-in panel (tests/cloud.mjs).
//
//   node tests/helpers/dev-backend.mjs [port]        # default 8788
//
// An in-memory Postgres (PGlite) and a dry-run mailer: codes are kept in the
// process instead of being sent, and GET /__outbox returns them so a test can
// read "the email". Allowed origins come from BACKEND_CORS_ORIGINS
// (default http://localhost:3000). Never used in production: the real hub
// runs the backend with SMTP (server/BACKEND.md).
import http from "node:http";
import { openDb, migrate } from "../../server/backend/db.mjs";
import { loadCatalogue } from "../../server/backend/catalogue.mjs";
import { createBackend } from "../../server/backend/index.mjs";
import { dryRunMailer } from "../../server/backend/accounts.mjs";
import { parseOrigins } from "../../server/backend/http.mjs";

const port = Number(process.argv[2] || process.env.PORT || 8788);
const origins = parseOrigins(process.env.BACKEND_CORS_ORIGINS || "http://localhost:3000");
const db = await openDb({ pglite: true });
await migrate(db);
const mailer = dryRunMailer({ enabled: true });
const be = createBackend({ db, catalogue: loadCatalogue(), mailer, origins, log: { warn() {}, log() {} } });

http
  .createServer(async (req, res) => {
    if (req.url === "/__outbox") {
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      return res.end(JSON.stringify(mailer.outbox.map(({ to, code, purpose }) => ({ to, code, purpose }))));
    }
    if (await be.handle(req, res)) return;
    res.writeHead(404);
    res.end();
  })
  .listen(port, () => console.log(`dev backend on http://localhost:${port}/api (mail kept in memory, GET /__outbox)`));
