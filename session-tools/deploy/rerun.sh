#!/bin/bash
# Rerun the failed browser tests one at a time on the test build (port 3000). demonhunter needs the TypeScript loader.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; LOG=$S/deploy/rerun.log; : > $LOG
cd /home/user/wain
for t in nos fuel tach fullrace demonhunter; do
  while [ $(free -m | awk 'NR==2{print $7}') -lt 2500 ]; do sleep 10; done
  a=$(date +%s)
  if [ $t = demonhunter ]; then timeout 1500 node --experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs tests/demonhunter.mjs > $S/deploy/r-$t.log 2>&1
  else timeout 1500 node tests/$t.mjs > $S/deploy/r-$t.log 2>&1; fi
  echo "$t exit $? $(( $(date +%s) - a )) s load $(cut -d' ' -f1 /proc/loadavg)" >> $LOG
done
echo ALLDONE >> $LOG
