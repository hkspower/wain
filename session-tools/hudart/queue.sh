#!/bin/bash
# After the bottle: the race bar, then each object whose test picture has been approved (a file ok-<name> with its sample count).
while ! ls /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/v-nos.jpg >/dev/null 2>&1; do sleep 5; done
echo 64 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/ok-race-bar
for o in "bar race-bar" "minimap minimap" "gauges gauges" "plates plates"; do set -- $o
  while [ ! -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/ok-$2 ]; do sleep 4; [ -e /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/stop ] && exit; done
  /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/go.sh $1 $2 $(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/ok-$2)
done
