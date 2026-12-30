cd /home/user/wain
for id in $(python3 -c "import json;print(' '.join(c['id'] for c in json.load(open('press/renders/cars.json'))))"); do
  python3.13 tools/blender/render_cars.py --only $id --force --shot rear --lamp-boost 1.4 --width 1920 --height 720 --samples 96 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear/$id-rear.log 2>&1
  python3.13 tools/blender/render_cars.py --only $id --force --shot tail --lamp-boost 1.4 --width 1600 --height 900 --samples 64 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear/$id-tail.log 2>&1
done
echo DONE > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear/DONE
