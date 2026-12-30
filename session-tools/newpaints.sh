#!/bin/bash
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad
cd /home/user/wain
for car in dodge supra r35 bugatti porsche r34 mini ford cyber-truck; do
  while IFS='|' read -r pid pname; do
    f=$S/newpaints/$car/$pid/$car-$pid.png
    [ -f "$f" ] && continue
    nice -n 10 python3.13 tools/blender/render_cars.py --glb-dir $S/newcars/glb --cars $S/newcars/cars.json --only $car --paints-file $S/paints.json --paint-id $pid --exposure -0.4 --width 640 --height 360 --samples 32 --out $S/newpaints/$car/$pid >> $S/newpaints.log.detail 2>&1
  done < $S/newpaint-ids.txt
  args=()
  while IFS='|' read -r pid pname; do f=$S/newpaints/$car/$pid/$car-$pid.png; [ -f "$f" ] && args+=(-label "$pname" "$f"); done < $S/newpaint-ids.txt
  montage "${args[@]}" -tile 4x3 -geometry 480x270+2+2 -background '#0b0c10' -fill white -pointsize 14 $S/newpaints/$car-sheet.jpg >> $S/newpaints.log.detail 2>&1
  echo "$(date -u +%H:%M) SHEET $car" >> $S/newpaints.log
done
echo NEWPAINTSDONE >> $S/newpaints.log
