#!/bin/bash
# Final checks on the release candidate: type check, node tests, then the browser tests one at a time through the team lock.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; D=$S/final; LOG=$D/results.log; : > $LOG
cd /home/user/wain
a=$(date +%s); timeout 600 npx tsc --noEmit -p . > $D/tsc.log 2>&1; echo "tsc exit $? $(( $(date +%s) - a )) s" >> $LOG
N="node --experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs"
for t in revs launch drivetrain parity gas braking body dynamics suspension demon flare; do
  timeout 900 $N tests/$t.mjs > $D/n-$t.log 2>&1; echo "node $t exit $?" >> $LOG
done
for t in nos fuel fullrace demonhunter; do
  a=$(date +%s); timeout 1500 bash $S/deploy/browser-turn.sh "final-$t" node tests/$t.mjs > $D/b-$t.log 2>&1
  echo "browser $t exit $? $(( $(date +%s) - a )) s" >> $LOG
done
echo ALLDONE >> $LOG
