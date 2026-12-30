#!/bin/bash
cd /home/user/wain
for shot in hero side rear; do
  nice -n 10 python3.13 tools/blender/render_cars.py --glb-dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb --cars /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/cars.json --shot $shot --exposure -0.4 --width 1920 --height 1080 --samples 128 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/r >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars.log 2>&1
  echo "$(date -u +%H:%M) done $shot" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars.log
done
echo NEWCARSDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars.log
