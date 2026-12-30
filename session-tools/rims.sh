#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/queue.sh" >/dev/null; do sleep 60; done
echo "$(date -u +%H:%M) START rims" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rims.log
python3.13 tools/blender/render_cars.py --wheel 60,10,1.6 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rims --width 1920 --height 1080 --samples 128 >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rims.log.detail 2>&1
echo "$(date -u +%H:%M) RIMSDONE" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rims.log
