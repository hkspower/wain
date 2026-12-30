#!/bin/bash
cd /home/user/wain
for shot in headlamp tail; do
  for car in supra r35 r34 porsche bugatti dodge mini ford; do
    nice -n 10 python3.13 tools/blender/render_cars.py --glb-dir "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb" --cars "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/cars.json" --out "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/night-final" --only $car --shot $shot --night --width 1920 --height 1080 --samples 96 >> "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/night-final.log" 2>&1
  done
done
echo "ALLDONE" >> "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/night-final.log"
