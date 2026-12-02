#!/bin/sh
# Builds DATABASE_URL from a password file (docker-compose.backend.yml),
# then hands over to the hub. The password is URL-encoded and never echoed.
set -eu
if [ -z "${DATABASE_URL:-}" ] && [ -n "${DATABASE_PASSWORD_FILE:-}" ] && [ -r "$DATABASE_PASSWORD_FILE" ]; then
  DATABASE_URL="$(node -e '
    const fs = require("fs");
    const pw = fs.readFileSync(process.env.DATABASE_PASSWORD_FILE, "utf8").trim();
    const u = encodeURIComponent(process.env.DATABASE_USER || "gulf_app");
    const h = process.env.DATABASE_HOST || "db";
    const d = process.env.DATABASE_NAME || "gulf";
    process.stdout.write(`postgres://${u}:${encodeURIComponent(pw)}@${h}:5432/${d}`);
  ')"
  export DATABASE_URL
fi
exec "$@"
