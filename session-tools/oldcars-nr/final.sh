#!/bin/bash
# The eight old-shape cars at 4K, one at a time. A finished picture is never made twice.
cd /home/user/wain; mkdir -p /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/final
for c in gulf-coupe-rs anniversary-30 efreet-rx storm-s8 wain-special deera-sedan salmiya-turbo efreet-rx-kai; do
  [ -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/final/$c-hero.png ] && continue
  echo "$(date -u +%H:%M) START $c" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/logs/final.log
  python3.13 tools/blender/render_flagship.py --dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr --only $c --samples 96 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/final >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/logs/final.detail 2>&1
  if [ -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/final/$c-hero.png ]; then echo "$(date -u +%H:%M) DONE $c" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/logs/final.log; else echo "$(date -u +%H:%M) FAIL $c" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/logs/final.log; fi
done
