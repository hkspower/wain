#!/bin/bash
cd /home/user/wain
timeout 1500 python3.13 tools/blender/render_flagship.py --dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr --preview --force --only zeta-300-gtr,zeta-300,kaiju-r,falcon-720,sahara-v12,hawally-2t,sharq-hatch,jahra-pickup,truck --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/prev5 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/logs/prev5.log 2>&1
