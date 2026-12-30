cd /home/user/wain
for id in overpass-640 overpass-2180 canal-3300 overpass-4180 overpass-6250 overpass-7720; do
  python3.13 tools/blender/render_cars.py --cars /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bridges_m/bridges.json --glb-dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bridges_m/glb --only $id --force --width 1920 --height 1080 --samples 96 --exposure 0.9 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bridges_m/all > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bridges_m/all/$id.log 2>&1
done
echo DONE > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bridges_m/all/DONE
