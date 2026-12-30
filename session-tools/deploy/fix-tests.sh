#!/bin/bash
# After the dial fix: wait for the test build, serve it on port 3000, run the dial test then the nitrous test, one at a time.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; LOG=$S/deploy/fix-tests.log; : > $LOG; R=$S/live/r6/.next/standalone
until ! pgrep -f "next build" >/dev/null; do sleep 5; done
if grep -q "Failed to compile\|Type error\|Build error" $S/live/build6f.log || [ ! -f $R/server.js ]; then echo "BUILD FAILED" >> $LOG; exit 1; fi
cd $R && { [ -d .next/static ] || cp -r ../static .next/static; }; [ -d public ] || cp -r ../../public public
(PORT=3000 HOSTNAME=127.0.0.1 NODE_ENV=production setsid nohup node server.js > $S/deploy/server-fix.log 2>&1 &); sleep 4
echo "built and serving $(date -u +%T)" >> $LOG
cd /home/user/wain
for t in tach nos; do
  while [ $(free -m | awk 'NR==2{print $7}') -lt 2500 ]; do sleep 10; done
  a=$(date +%s); timeout 1500 node tests/$t.mjs > $S/deploy/fix-$t.log 2>&1; echo "$t exit $? $(( $(date +%s) - a )) s load $(cut -d' ' -f1 /proc/loadavg)" >> $LOG
done
echo ALLDONE >> $LOG
