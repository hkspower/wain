cd /home/user/wain
for id in $(python3 -c "import json;print(' '.join(c['id'] for c in json.load(open('press/renders/cars.json'))))"); do
  for sh in hood glass side; do
    python3.13 tools/blender/render_cars.py --only $id --preview --force --shot $sh --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hg > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hg/$id-$sh.log 2>&1
  done
done
echo DONE > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hg/DONE
