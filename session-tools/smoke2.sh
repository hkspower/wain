#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/(short|doors|cabin|pano|yellow|ik|dial2).sh" >/dev/null; do sleep 60; done
python3.13 tools/blender/render_smoke.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/road/glb/road.glb --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke-full2 >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke2.log 2>&1
echo SMOKE2DONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke2.log
