#!/bin/bash
# Every 15 s: Blender gets what is left over (scheduler group 15), browsers and tests go first (-6).
while :; do
  for p in $(pgrep -f "python3.13 .*tools/blender/"); do echo 15 > /proc/$p/autogroup; done 2>/dev/null
  for p in $(pgrep -f "tests/.*\.mjs|site-shots.mjs|next dev|next-server|chrome-linux64/chrome|google-chrome"); do echo -6 > /proc/$p/autogroup; done 2>/dev/null
  sleep 15
done
