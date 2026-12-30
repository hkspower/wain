#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/(short|doors|cabin).sh" >/dev/null; do sleep 60; done
echo "$(date -u +%H:%M) START pano" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/pano.log
python3.13 tools/blender/render_lights.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/road/glb/road.glb --lamp /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street-assets/glb/street-lamp.glb --views pano --width 4096 --samples 128 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/pano >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/pano.log.detail 2>&1
echo "$(date -u +%H:%M) PANODONE" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/pano.log
