#!/bin/bash
# One final: go.sh <object> <name> <samples>
cd /home/user/wain
python3.13 -u tools/blender/render_hud_objects.py --object $1 --map /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/map.json --gauges /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/gauges/gauges.json --text /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/text.json --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/final/$2.png --samples $3 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/final-$2.log 2>&1
python3.13 -c "
from PIL import Image; im=Image.open('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/final/$2.png').convert('RGB'); im.save('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/final/$2.jpg',quality=94,subsampling=0); im.resize((1280,720)).save('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudart/v-$2.jpg',quality=88)"
