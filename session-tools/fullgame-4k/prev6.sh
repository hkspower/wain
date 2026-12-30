#!/bin/bash
cd /home/user/wain
timeout 900 python3.13 tools/blender/render_game.py --scene /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/sharq --at 21 --views front,rear,side,wide,wide-back,hero --preview --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/prev6/sharq > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/logs/prev6-sharq.log 2>&1
echo "sharq exit $?"
timeout 900 python3.13 tools/blender/render_game.py --scene /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/salmiya --at 0 --views front,rear,side,wide,wide-back,hero --preview --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/prev6/salmiya > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/logs/prev6-salmiya.log 2>&1
echo "salmiya exit $?"
