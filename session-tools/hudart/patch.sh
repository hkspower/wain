#!/bin/bash
cd /home/user/wain; i=0
for r in 0.13,0.37,0.25,0.68 0.85,0.35,0.95,0.56; do i=$((i+1)); python3.13 -u tools/blender/render_minimap.py --map /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/map.json --labels /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/labels.png --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/patch$i.png --width 2560 --height 1440 --samples 48 --region $r > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/patch$i.log 2>&1; done
echo done > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/patch.ok
