#!/bin/bash
# browser.sh <root> <tests...>: my dev server up on 3041, tests one at a time, then down again. Run through the gate.
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; R=$1; shift; cd $B/$R
(NODE_OPTIONS=--max-old-space-size=2560 NEXT_TELEMETRY_DISABLED=1 setsid nohup npx next dev -p 3041 > $B/dev-$R.log 2>&1 9>&- &)
for i in $(seq 1 60); do curl -s -o /dev/null http://localhost:3041/race && break; sleep 5; done
$B/btest.sh $R 3041 "$@"
ln -sfn /home/user/wain/unity unity
for k in unity-sync unreal-sync; do BASE=http://localhost:3041 timeout 300 node scripts/check-$k.mjs > $B/f-$R-$k.txt 2>&1; echo "$R $k exit $?" >> $B/b-summary.txt; done; rm -f unity
$B/devstop.sh; sleep 3
