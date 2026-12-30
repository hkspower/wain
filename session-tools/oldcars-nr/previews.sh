#!/bin/bash
# Two at a time: the small previews spend half their time on one core.
cd /home/user/wain
printf '%s\n' "$@" | xargs -P 2 -I{} timeout 600 bash -c 'python3.13 tools/blender/render_flagship.py --dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr --only {} --preview --force --keep-blend /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/{}.blend --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/preview > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/logs/preview-{}.log 2>&1'
echo done > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/logs/previews.done
