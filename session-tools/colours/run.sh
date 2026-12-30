cd /home/user/wain
for id in $(python3 -c "import json;print(' '.join(r['id'] for r in json.load(open('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/colours/paints.json'))))"); do
  [ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/colours/all/gulf-coupe-rs-$id.png ] && continue
  python3.13 tools/blender/render_cars.py --only gulf-coupe-rs --force --width 1024 --height 576 --samples 64 --paints-file /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/colours/paints.json --paint-id $id --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/colours/all > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/colours/all/$id.log 2>&1
done
echo DONE > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/colours/all/DONE
