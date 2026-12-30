#!/bin/bash
cd /home/user/wain
OUT=$1; mkdir -p $OUT
for t in test:standin test:demonmarks test:doorfit test:max-core check:shell-fit check:shell-caps check:shells check:blender test:stripes test:hoodfit test:hoodmark test:hoodclear test:glassfit test:perch test:plates test:caching test:rigsync test:roofline test:headfit; do
  timeout 900 npm run $t > $OUT/$t.log 2>&1; echo "$t rc=$?" >> $OUT/summary.txt
done
npm run gen:flankcuts -- --check > $OUT/gencheck.log 2>&1; echo "gen:flankcuts --check rc=$?" >> $OUT/summary.txt
node scripts/export-car-profiles.mjs > $OUT/export.log 2>&1; git diff --exit-code --stat tools/blender/profiles.json >> $OUT/export.log 2>&1; echo "export-profiles-unchanged rc=$?" >> $OUT/summary.txt
curl -s -o /dev/null --max-time 300 http://localhost:3000/race
for t in check:caredges test:size test:demon test:decals test:body test:faces; do
  timeout 1500 npm run $t > $OUT/$t.log 2>&1; echo "$t rc=$?" >> $OUT/summary.txt
done
git status --short >> $OUT/status.txt
echo DONE >> $OUT/summary.txt
