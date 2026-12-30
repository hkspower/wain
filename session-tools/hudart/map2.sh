#!/bin/bash
cd /home/user/wain
while pgrep -f "hudart/queue2.sh" >/dev/null; do sleep 4; done
python3.13 -u tools/blender/render_minimap.py --map /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/map.json --labels /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/labels.png --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/final/full-map.png --width 2560 --height 1440 --samples 40 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/final-map.log 2>&1
python3.13 -c "
from PIL import Image; im=Image.open('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/final/full-map.png').convert('RGB'); im.save('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/final/full-map.jpg',quality=94,subsampling=0); im.resize((1280,720)).save('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/v-map.jpg',quality=88)"
