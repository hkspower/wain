#!/bin/bash
cd /home/user/wain
for t in morning afternoon; do nice -n 10 python3.13 tools/blender/render_towers.py --glb /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street-assets/glb/kuwait-towers.glb --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-day --time $t >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-day.log 2>&1; done
echo DAYDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-day.log
