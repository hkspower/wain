#!/bin/bash
# The street set and what follows it start when the shorter pictures are done and there is memory: no other render for 4 minutes and 6 GB available.
n=0; while [ $n -lt 24 ]; do if pgrep -f "^(/[^ ]*/)?python3.13 .*tools/blender/" >/dev/null || [ $(free -m | awk 'NR==2{print $7}') -lt 6000 ]; then n=0; else n=$((n+1)); fi; sleep 10; done
/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/windows-now.sh
(setsid nohup /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/street-now.sh >/dev/null 2>&1 &); sleep 3
exec /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/after-street.sh
