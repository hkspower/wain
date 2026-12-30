#!/bin/bash
cd /home/user/wain; mkdir -p /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/crops
c() { timeout 300 python3.13 tools/blender/render_flagship.py --dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr --force --only $1 --samples 32 --crop $2 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/crops/tmp > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/logs/crop-$3.log 2>&1; mv /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/crops/tmp/$1-hero-crop.png /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/crops/$3.png; }
c zeta-300-gtr 0.57,0.28,0.92,0.48 gtr-wing
c zeta-300-gtr 0.12,0.46,0.42,0.76 gtr-nose
c zeta-300-gtr 0.44,0.55,0.60,0.78 gtr-wheel
echo done > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/logs/crops.done
