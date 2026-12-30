#!/bin/bash
# One job of mine at a time, load under 13 and 4 GB free. Browser jobs go first, once the tach rerun is done and
# the team's browser lock is free; they take that lock themselves (deploy/browser-turn.sh). Node jobs stay off it.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; B=$S/bodyroll; cd $B; mkdir -p jobs done
exec 9>$B/.heavy.lock; flock 9; rm -f jobs/stop
while [ ! -f jobs/stop ]; do
  l=$(cut -d' ' -f1 /proc/loadavg); m=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); br=$(ls jobs | grep browser | head -1); no=$(ls jobs | grep -v browser | head -1); j=""
  if [ $m -ge 4000 ] && awk "BEGIN{exit !($l<13)}"; then
    if [ -n "$br" ] && grep -q "TACH-RERUN DONE" $S/deploy/fix-tests.log && [ ! -d $S/deploy/browser.lock ]; then j=$br; elif [ -n "$no" ]; then j=$no; fi
  fi
  if [ -z "$j" ]; then sleep 15; continue; fi
  mv jobs/$j done/$j; echo "$(date +%T) start (load $l, $m MB): $j" >> gate.log; bash done/$j 9>&-; echo "$(date +%T) exit $?: $j" >> gate.log
done
