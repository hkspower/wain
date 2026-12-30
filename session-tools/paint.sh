#!/bin/bash
cd /home/user/wain
echo "$(date -u +%H:%M) START paint" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/paint.log
python3.13 tools/blender/render_cars.py --layers --width 960 --height 540 --samples 48 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/paint-pass >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/paint.log.detail 2>&1
echo "$(date -u +%H:%M) PAINTDONE" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/paint.log
