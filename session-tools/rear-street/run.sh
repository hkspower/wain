#!/bin/bash
cd /home/user/wain
while pgrep -f 'render_cars.py|render_lights.py|render_signs.py|render_cluster.py|render_race.py' >/dev/null; do sleep 30; done
for c in $(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street/ids.txt); do
  python3.13 tools/blender/render_race.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street/road/glb/road.glb --cars $c --views rear --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street --width 2560 --height 1440 --samples 96 >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street/render.log 2>&1
  echo "done $c $?" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street/render.log
done
echo ALLDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street/render.log
