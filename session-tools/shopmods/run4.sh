while pgrep -f "shopmods/run3.sh" >/dev/null; do sleep 10; done
cd /home/user/wain
nice -n 12 python3.13 tools/blender/render_mods.py --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shopmods/png --fonts /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers/fonts --art /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shopmods/art --set more > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shopmods/run-m.log 2>&1
