#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/short.sh" >/dev/null; do sleep 60; done
echo "$(date -u +%H:%M) START smoke" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke.log
python3.13 tools/blender/render_smoke.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/road/glb/road.glb --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke-full >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke.log.detail 2>&1
echo "$(date -u +%H:%M) SMOKEDONE" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke.log
