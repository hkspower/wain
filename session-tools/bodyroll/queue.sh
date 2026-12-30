#!/bin/bash
# queue.sh: takes one job at a time from jobs/ in name order, through the gate. Drop a file in, it runs; "stop" ends it.
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; cd $B; mkdir -p jobs done
while [ ! -f jobs/stop ]; do
  while pgrep -f "tests/_p/body.mjs" > /dev/null && [ ! -f b-summary.txt ]; do sleep 15; done
  j=$(ls jobs | head -1); if [ -z "$j" ]; then sleep 10; continue; fi
  mv jobs/$j done/$j; ./gate.sh bash done/$j; done
