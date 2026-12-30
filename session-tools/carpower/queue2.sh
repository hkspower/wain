#!/bin/bash
# After the first queue: the small measuring scripts, one at a time, on the same rule.
P=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/carpower
ready() { awk '{exit !($1 < 8)}' /proc/loadavg && [ "$(free -m | awk '/Mem/{print $7}')" -ge 4096 ]; }
until grep -q finished $P/gated.txt 2>/dev/null; do sleep 20; done
one() { until ready; do sleep 20; done; timeout 200 $P/run.sh "$@"; }
one $P/extras.mjs $P/base-game > $P/extras-before.txt 2>&1
one $P/extras.mjs $P/repo/src/game > $P/extras-after.txt 2>&1
one $P/table.mjs $P/repo/src/game all pairs > $P/after.txt 2>&1
one $P/races.mjs $P/base-game all > $P/races-before.txt 2>&1
one $P/races.mjs $P/repo/src/game all > $P/races-after.txt 2>&1
one tests/gas.mjs > $P/log-gas.txt 2>&1; echo "gas exit $?" >> $P/gated.txt
echo "queue2 finished" >> $P/gated.txt
