#!/bin/sh
# Replace www.wainkw.com's site folder with a release archive, and rebuild only
# the `wain` container. Runs inside a helper container (image docker:27-cli, with
# /docker/apache mounted at the same path and the Docker socket), started through
# the Hostinger API by hand, one run, deleted afterwards. docs/vps.md.
#
#   ARCHIVE_URL=<raw url> ARCHIVE_SHA=<sha256> EXPECT_COMMIT=<sha> EXPECT_DIGEST=<digest>
#   sh deploy-free.sh             # look only: checks the archive, changes nothing
#   CONFIRM=yes ...               # backs up, replaces public_html, rebuilds wain
#
# It stops, changing nothing, when the download, the sha256, the build.json commit
# or digest, or the Dockerfile's public_html copy is not what was expected.
set -eu
SITE=${SITE:-/docker/apache/sites/wainkw.com}
COMPOSE=${COMPOSE:-/docker/apache/docker-compose.yml}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
WORK=$SITE/storage/deploy-$STAMP
: "${ARCHIVE_URL:?}" "${ARCHIVE_SHA:?}" "${EXPECT_COMMIT:?}" "${EXPECT_DIGEST:?}"

apk add --no-cache unzip wget >/dev/null
mkdir -p "$WORK/stage"
wget -qO "$WORK/archive.zip" "$ARCHIVE_URL"
GOT=$(sha256sum "$WORK/archive.zip" | cut -d' ' -f1)
[ "$GOT" = "$ARCHIVE_SHA" ] || { echo "STOP sha256 $GOT"; exit 1; }
unzip -q "$WORK/archive.zip" -d "$WORK/stage"
grep -q "\"commit\": *\"$EXPECT_COMMIT\"" "$WORK/stage/build.json" || { echo "STOP commit"; exit 1; }
grep -q "\"digest\": *\"$EXPECT_DIGEST\"" "$WORK/stage/build.json" || { echo "STOP digest"; exit 1; }
grep -q 'COPY public_html' "$SITE/Dockerfile" || { echo "STOP Dockerfile"; exit 1; }
echo "OK archive $GOT, build $EXPECT_COMMIT, $(find "$WORK/stage" -type f | wc -l) files"
[ "${CONFIRM:-}" = yes ] || { echo "look only; set CONFIRM=yes to replace"; exit 0; }

mkdir -p "$SITE/storage/pre-free-$STAMP"
cp -a "$SITE/public_html/." "$SITE/storage/pre-free-$STAMP/"
# The archive is the static export: it has no api/. The PHP endpoints live only
# in public_html/api, so they are kept across the replace. Three deploys on
# 9 December ran without this and the site answered 404 on /api/wain.php.
find "$SITE/public_html" -mindepth 1 -maxdepth 1 ! -name api -exec rm -rf {} +
cp -a "$WORK/stage/." "$SITE/public_html/"
[ -f "$SITE/public_html/api/wain.php" ] || echo "WARNING no api/wain.php in public_html: the back end answers 404"
grep -q "\"commit\": *\"$EXPECT_COMMIT\"" "$SITE/public_html/build.json" || { echo "STOP after copy"; exit 1; }
docker build -t apache-wain "$SITE"
docker compose -p apache -f "$COMPOSE" up -d --no-deps --force-recreate wain
echo "DONE $EXPECT_COMMIT backup storage/pre-free-$STAMP"
