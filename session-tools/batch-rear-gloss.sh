#!/bin/bash
cd /home/user/wain
for car in supra r35 r34 porsche bugatti dodge mini ford; do
  nice -n 10 python3.13 tools/blender/render_cars.py --glb-dir "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb" --cars "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/cars.json" --out "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/taillamp-final" --only $car --shot taillamp --night --width 1920 --height 1080 --samples 96 >> "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/batch-rear-gloss.log" 2>&1
done
echo "TAILDONE" >> "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/batch-rear-gloss.log"
for car in supra r35 r34 porsche bugatti dodge mini ford; do
  nice -n 10 python3.13 tools/blender/render_cars.py --glb-dir "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/glb" --cars "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars/cars.json" --out "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/gloss-final" --only $car --finish gloss --width 1920 --height 1080 --samples 96 >> "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/batch-rear-gloss.log" 2>&1
done
echo "ALLDONE" >> "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/batch-rear-gloss.log"
