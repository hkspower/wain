#!/bin/bash
cd /home/user/wain
OUT=$1; mkdir -p $OUT
for t in check:shell-fit check:shell-caps check:shells check:blender test:doorfit test:stripes test:hoodfit test:hoodmark test:hoodclear test:glassfit test:perch test:plates test:caching test:rigsync test:headfit test:roofline; do
  timeout 900 npm run $t > $OUT/$t.log 2>&1; echo "$t rc=$?" >> $OUT/summary.txt
done
node scripts/export-car-profiles.mjs > $OUT/export.log 2>&1; git diff --exit-code --stat tools/blender/profiles.json >> $OUT/export.log 2>&1; echo "export-profiles-unchanged rc=$?" >> $OUT/summary.txt
echo DONE >> $OUT/summary.txt
