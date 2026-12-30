#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/(short|doors|cabin|pano).sh" >/dev/null; do sleep 60; done
echo "$(date -u +%H:%M) START yellow" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/yellow.log
python3.13 tools/blender/render_lights.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/road/glb/road.glb --lamp /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street-assets/glb/street-lamp.glb --views street,head --yellow --haze 0.0016 --width 3840 --height 2160 --samples 128 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/yellow >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/yellow.log.detail 2>&1
echo "$(date -u +%H:%M) YELLOWDONE" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/yellow.log
