cd /home/user/wain
for id in $(python3 -c "import json;print(' '.join(c['id'] for c in json.load(open('press/renders/cars.json'))))"); do
  node tools/shots/decals.mjs $id > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers/$id.log 2>&1
done
mkdir -p /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers/out
cp press/decals/*.png /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers/out/ 2>/dev/null
echo DONE > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers/DONE
