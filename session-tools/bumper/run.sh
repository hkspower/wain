cd /home/user/wain
for id in $(python3 -c "import json;print(' '.join(c['id'] for c in json.load(open('press/renders/cars.json'))))"); do
  python3.13 tools/blender/render_cars.py --only $id --force --shot bumper --width 1280 --height 720 --samples 48 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bumper/all > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bumper/all/$id.log 2>&1
done
echo DONE > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bumper/all/DONE
