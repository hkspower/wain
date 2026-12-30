cd /home/user/wain
while pgrep -f "scratchpad/q5.sh" >/dev/null; do sleep 3; done
python3.13 tools/blender/render_minimap.py --map /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/map.json --labels /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/labels.png --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/p4.png --preview > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/log4.txt 2>&1
