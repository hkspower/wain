#!/bin/bash
# gate.sh <cmd...>: my one heavy job at a time, and only when the machine has room (load under 13 for node scripts, 4 GB free; browser jobs wait for 8 themselves). Waits otherwise.
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll
exec 9>$B/.heavy.lock; flock 9
while :; do l=$(cut -d' ' -f1 /proc/loadavg | cut -d. -f1); m=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); [ "$l" -lt 13 ] && [ "$m" -ge 4000 ] && break; sleep 20; done
echo "$(date +%T) start (load $l, $m MB): $*" >> $B/gate.log; "$@"; r=$?; echo "$(date +%T) exit $r: $*" >> $B/gate.log; exit $r
