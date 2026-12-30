#!/bin/bash
cd /home/user/wain
C="--glb-dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb --cars /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/cars.json --exposure -1.3 --width 1920 --height 1080 --samples 128 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newrims"
nice -n 10 python3.13 tools/blender/render_cars.py $C --only mini,bugatti,dodge,porsche,r34,supra,r35 --wheel "60,10,1.6" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newrims.log 2>&1
nice -n 10 python3.13 tools/blender/render_cars.py $C --only ford,cyber-truck --wheel "55,8,2.4" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newrims.log 2>&1
echo NEWRIMSDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newrims.log
