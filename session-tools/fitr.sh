#!/bin/bash
cd /home/user/wain
for v in stock spoiler gold-rims attack-kit black-rims laser-lamps; do
  if [ $v = stock ]; then G=press/renders/glb; else G=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fit/$v/glb; fi
  for shot in hero rear; do
    [ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fit/$v/render/zeta-300-$shot.png ] && continue
    mkdir -p /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fit/$v/render
    python3.13 tools/blender/render_cars.py --glb-dir $G --only zeta-300 --shot $shot --width 960 --height 540 --samples 48 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fit/$v/render >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fit.log.detail 2>&1
  done
  echo "$(date -u +%H:%M) done $v" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fit.log
done
echo "$(date -u +%H:%M) FITDONE" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fit.log
