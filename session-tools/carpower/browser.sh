#!/bin/bash
# One dev server and one browser, only on a quiet machine, both closed after.
P=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/carpower
ready() { awk '{exit !($1 < 8)}' /proc/loadavg && [ "$(free -m | awk '/Mem/{print $7}')" -ge 4096 ]; }
until grep -q "queue2 finished" $P/gated.txt 2>/dev/null; do sleep 20; done
until ready; do sleep 20; done
cd $P/repo; setsid node node_modules/next/dist/bin/next dev -p 3051 > $P/dev.log 2>&1 & S=$!
for i in $(seq 1 60); do grep -q "Ready" $P/dev.log && break; sleep 3; done
timeout 2400 $P/run.sh $P/ingame.mjs > $P/ingame.txt 2>&1; echo "browser exit $?" >> $P/gated.txt
kill -TERM -- -$S 2>/dev/null; sleep 3; kill -KILL -- -$S 2>/dev/null
echo "browser finished" >> $P/gated.txt
