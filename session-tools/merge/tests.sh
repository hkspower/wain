#!/bin/bash
# The game tests on the merged code, one at a time (a browser each). Results: S/merge/results.txt, one log each.
cd /home/user/wain; O=$1; mkdir -p $O/logs; : > $O/results.txt
for t in fullrace nos tach fuel demon demonhunter gas taillights engines topspeed mods lights ik; do
  c=$(node -e "console.log((require('./package.json').scripts['test:'+process.argv[1]])||'node tests/'+process.argv[1]+'.mjs')" $t)
  a=$(date +%s); timeout 1500 bash -c "$c" > $O/logs/$t.log 2>&1; r=$?; echo "$t exit $r $(( $(date +%s) - a )) s" >> $O/results.txt
done; echo END >> $O/results.txt
