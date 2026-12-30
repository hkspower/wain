#!/bin/bash
cd /home/user/wain
C="--glb-dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb --cars /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/cars.json --exposure -1.3 --width 1280 --height 720 --samples 96 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders"
nice -n 10 python3.13 tools/blender/render_cars.py $C --shot door >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log 2>&1
echo "$(date -u +%H:%M) done door" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log
nice -n 10 python3.13 tools/blender/render_cars.py $C --shot fender >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log 2>&1
echo "$(date -u +%H:%M) done fender" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log
nice -n 10 python3.13 tools/blender/render_cars.py $C --wheel "60,10,1.6" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log 2>&1
echo "$(date -u +%H:%M) done wheel" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log
nice -n 10 python3.13 tools/blender/render_cars.py $C --shot glass >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log 2>&1
echo NEWSHADERSDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newshaders.log
