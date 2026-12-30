#!/bin/bash
cd /home/user/wain
for c in dodge mini ford bugatti porsche r34 supra r35 cyber-truck; do
  nice -n 10 python3.13 tools/blender/render_reflection.py --car $c --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/road/glb/road.glb --glb-dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb --views side,close --width 1920 --height 1080 --samples 96 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/refl-new/r >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/refl-new.log 2>&1
  echo "$(date -u +%H:%M) done $c" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/refl-new.log
done
echo REFLDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/refl-new.log
