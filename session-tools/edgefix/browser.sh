#!/bin/bash
cd /home/user/wain
OUT=$1; mkdir -p $OUT
for t in check:caredges test:size test:decals test:demon test:tailfit test:taillights test:lamps test:faces test:carbon test:body test:police test:crew test:flags check:stripe check:fleet check:carpixels check:paint; do
  s=$(date +%s); timeout 1500 npm run $t > $OUT/$t.log 2>&1; echo "$t rc=$? $(( $(date +%s)-s ))s" >> $OUT/summary.txt
done
s=$(date +%s); timeout 1500 node tools/shots/shelldrift.mjs > $OUT/shelldrift.log 2>&1; echo "shelldrift rc=$? $(( $(date +%s)-s ))s" >> $OUT/summary.txt
echo DONE >> $OUT/summary.txt
