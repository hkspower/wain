#!/bin/bash
# One job of mine at a time. Browser jobs (jobs/*browser*) go first, whenever the load is under 8.
# While they wait, node jobs may run: load under 13, but not between 8 and 9.5, which is left to fall to 8.
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; cd $B; mkdir -p jobs done
exec 9>$B/.heavy.lock; flock 9
while [ ! -f jobs/stop ]; do
  l=$(cut -d' ' -f1 /proc/loadavg); m=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); br=$(ls jobs | grep browser | head -1); no=$(ls jobs | grep -v browser | head -1); j=""
  if [ $m -ge 4000 ]; then
    if [ -n "$br" ]; then if awk "BEGIN{exit !($l<8)}"; then j=$br; elif [ -n "$no" ] && awk "BEGIN{exit !($l>9.5 && $l<13)}"; then j=$no; fi
    elif [ -n "$no" ] && awk "BEGIN{exit !($l<13)}"; then j=$no; fi
  fi
  if [ -z "$j" ]; then sleep 15; continue; fi
  mv jobs/$j done/$j; echo "$(date +%T) start (load $l, $m MB): $j" >> gate.log; bash done/$j 9>&-; echo "$(date +%T) exit $?: $j" >> gate.log
done
