#!/bin/bash
cd /home/user/wain
nice -n 10 python3.13 tools/blender/render_towers.py --glb /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street-assets/glb/kuwait-towers.glb --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-final >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers.log 2>&1
echo TOWERSDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers.log
