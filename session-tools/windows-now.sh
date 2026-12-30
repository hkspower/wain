#!/bin/bash
# The building windows picture on its own, instead of after the whole street set (the owner asked for windows twice).
cd /home/user/wain
[ -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/walls/final/windows.png ] || python3.13 tools/blender/render_walls.py --data /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/walls/data --view windows --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/walls/final/windows.png --width 2560 --height 1440 --samples 64 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/walls/f2.txt 2>&1
