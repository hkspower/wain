#!/bin/bash
cd /home/user/wain
for spot in "sharq 420" "salmiya 2290"; do
  set -- $spot
  echo "$(date -u +%H:%M:%S) START $1 (s $2)"
  timeout 1500 node tools/shots/export-scene.mjs --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/$1 --s $2 --radius 450 --far 1600
  rc=$?
  echo "$(date -u +%H:%M:%S) END $1 exit $rc"
done
