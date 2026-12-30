#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/(newshaders|cards).sh" >/dev/null; do sleep 30; done
nice -n 10 python3.13 tools/blender/render_cars.py --glb-dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb --cars /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/cars.json --edges --exposure -1.3 --width 1280 --height 720 --samples 64 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newedges >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newedges.log 2>&1
echo NEWEDGESDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newedges.log
