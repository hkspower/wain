#!/bin/bash
# Waits until the machine is quieter, then type-checks the demo copy.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/demo
LOG=$S/logs/tsc.log
while true; do
  L=$(cut -d' ' -f1 /proc/loadavg | cut -d. -f1)
  A=$(free -m | awk '/Mem:/{print $7}')
  if [ "$L" -lt 8 ] && [ "$A" -ge 4096 ]; then break; fi
  echo "waiting: load $L avail ${A}MB $(date -u +%T)" > "$LOG"
  sleep 20
done
echo "started $(date -u +%T) load $(cat /proc/loadavg)" > "$LOG"
cd "$S/repo" && ./node_modules/.bin/tsc --noEmit -p . >> "$LOG" 2>&1
echo "exit $?" >> "$LOG"
