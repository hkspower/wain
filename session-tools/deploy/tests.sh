#!/bin/bash
# The browser tests on the test build, one at a time, when memory allows. Results: /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/deploy/tests.log
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; LOG=$S/deploy/tests.log; R=$S/live/r6/.next/standalone; : > $LOG
until ! pgrep -f "next build" >/dev/null || grep -q "Failed to compile\|Type error\|Build error" $S/live/build6t.log; do sleep 5; done
if grep -q "Failed to compile\|Type error\|Build error" $S/live/build6t.log || [ ! -f $R/server.js ]; then echo "BUILD FAILED" >> $LOG; exit 1; fi
cd $R && { [ -d .next/static ] || cp -r ../static .next/static; }; [ -d public ] || cp -r ../../public public
if ss -ltn | grep -q ":3000 "; then echo "PORT 3000 IS TAKEN, not touching it" >> $LOG; exit 1; fi
(PORT=3000 HOSTNAME=127.0.0.1 NODE_ENV=production setsid nohup node server.js > $S/deploy/server.log 2>&1 &); sleep 4
echo "race $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/race)" >> $LOG
cd /home/user/wain
for t in nos tach fuel demon demonhunter fullrace; do
  while [ $(free -m | awk 'NR==2{print $7}') -lt 2500 ]; do sleep 10; done
  a=$(date +%s); timeout 1500 node tests/$t.mjs > $S/deploy/t-$t.log 2>&1; echo "$t exit $? $(( $(date +%s) - a )) s" >> $LOG
done
echo ALLDONE >> $LOG
