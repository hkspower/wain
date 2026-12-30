#!/bin/bash
# gated.sh <out> <test>...: one test at a time; before each, wait for load under 8 and 4 GB free.
P=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/carpower; O=$1; shift
ready() { awk '{exit !($1 < 8)}' /proc/loadavg && [ "$(free -m | awk '/Mem/{print $7}')" -ge 4096 ]; }
for t in "$@"; do
  until ready; do sleep 20; done
  if [ "$t" = tsc ]; then (cd $P/repo && timeout 900 node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --incremental false) > $P/log-tsc.txt 2>&1
  else timeout 200 $P/run.sh tests/$t.mjs > $P/log-$t.txt 2>&1; fi
  echo "$t exit $? (load $(cut -d' ' -f1 /proc/loadavg))" >> $O
done
echo finished >> $O
