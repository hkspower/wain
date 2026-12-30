#!/bin/bash
# One heavy job of mine at a time, and only when the machine has room: load under 8, 4 GB free.
W=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/wings/work
exec 9>$W/gate.lock; flock 9
while :; do
  l=$(cut -d' ' -f1 /proc/loadavg); m=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)
  awk -v l=$l -v m=$m 'BEGIN{exit !(l<8 && m>=4096)}' && break
  sleep 20
done
echo "$(date -u +%H:%M:%S) start load $l free $m: $*" >> $W/gate.log
"$@"; r=$?
echo "$(date -u +%H:%M:%S) end $r" >> $W/gate.log; exit $r
