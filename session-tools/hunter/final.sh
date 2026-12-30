#!/bin/bash
# Demon Hunter at 4K: front, rear and side. A finished picture is never made twice.
cd /home/user/wain; mkdir -p /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final
for v in hero rear side; do
  [ -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final/demon-hunter-$v.png ] && continue
  echo "$(date -u +%H:%M) START $v" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final.log
  python3.13 tools/blender/render_flagship.py --dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr --only demon-hunter --shot $v --samples 96 --skin 0.007 --keep-blend /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final/demon-hunter-$v.blend --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final.log.detail 2>&1
  if [ -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final/demon-hunter-$v.png ]; then echo "$(date -u +%H:%M) DONE $v" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final.log; else echo "$(date -u +%H:%M) FAIL $v" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hunter/final.log; fi
done
