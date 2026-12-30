#!/bin/bash
# Run inside browser-turn.sh only: my server up, one browser script, my server down.
D=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop; page=$1; shift
until [ $(awk '{print int($1)}' /proc/loadavg) -lt 13 ] && [ $(free -m | awk 'NR==2{print $7}') -ge 4096 ]; do sleep 10; done
(setsid $D/dev.sh > $D/dev.log 2>&1 & echo $! > $D/dev.pid)
for i in $(seq 1 60); do [ "$(curl -s -o /dev/null -m 60 -w '%{http_code}' http://localhost:3031/$page)" = 200 ] && break; sleep 3; done
"$@"; rc=$?
kill -- -$(ps -o pgid= -p $(cat $D/dev.pid) | tr -d ' ') 2>/dev/null; sleep 2
exit $rc
