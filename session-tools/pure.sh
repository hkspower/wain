#!/bin/bash
cd /home/user/wain
for c in sahara-v12 black-demon falcon-720 efreet-rx-kai hawally-2t anniversary-30; do
  python3.13 tools/blender/render_cars.py --only $c --layers --pure-paint --width 960 --height 540 --samples 48 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/paint-pure >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/pure.log 2>&1
done
echo PUREDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/pure.log
