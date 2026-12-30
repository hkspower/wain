#!/bin/bash
# The true side profile of the two game cars in the game's own street: a preview, then the final. Renders take turns (turns.sh).
cd /home/user/wain
python3.13 tools/blender/render_game.py --scene /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/sharq --at $(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/4k.at) --views front --cam "0,-9,0.9" --aim "0,0.5,0.7" --lens 50 --name profile --glb-dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/cars2/glb --preview --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/profile/preview > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/profile/preview.log 2>&1
echo "PREVIEW END $?" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/profile/preview.log
