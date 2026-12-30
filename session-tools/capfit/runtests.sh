#!/bin/bash
# usage: runtests.sh <dir> <outdir>
cd "$1" || exit 1
mkdir -p "$2"
for t in ${TESTS:-check:shell-fit check:shell-caps test:max-core test:doorfit test:stripes test:demonmarks test:hoodfit test:hoodmark test:hoodclear test:glassfit test:perch test:headfit test:plates test:caching}; do
  s=$(date +%s)
  npm run -s $t > "$2/$t.log" 2>&1; rc=$?
  echo "$t rc=$rc $(( $(date +%s) - s ))s" >> "$2/summary.txt"
done
echo DONE >> "$2/summary.txt"
