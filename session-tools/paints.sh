#!/bin/bash
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad
cd /home/user/wain
while pgrep -f "scratchpad/(short|doors|cabin|pano|yellow|ik|dial2|paint).sh" >/dev/null; do sleep 60; done
CARS="zeta-300-gtr black-demon efreet-rx-kai sahara-v12 falcon-720 storm-s8 kaiju-r efreet-rx zeta-300 gulf-coupe-rs salmiya-turbo hawally-2t deera-sedan jahra-pickup sharq-hatch wain-special anniversary-30"
for car in $CARS; do
  echo "$(date -u +%H:%M) START $car" >> $S/paints.log
  while IFS='|' read -r pid pname; do
    f=$S/paints/$car/$pid/$car-$pid.png
    [ -f "$f" ] && continue
    python3.13 tools/blender/render_cars.py --only $car --paints-file $S/paints.json --paint-id $pid --width 960 --height 540 --samples 48 --out $S/paints/$car/$pid >> $S/paints.log.detail 2>&1
  done < $S/paint-ids.txt
  args=()
  while IFS='|' read -r pid pname; do
    f=$S/paints/$car/$pid/$car-$pid.png
    [ -f "$f" ] && args+=(-label "$pname" "$f")
  done < $S/paint-ids.txt
  montage "${args[@]}" -tile 9x5 -geometry 480x270+2+2 -background '#0b0c10' -fill white -pointsize 14 $S/paints/$car-sheet.jpg >> $S/paints.log.detail 2>&1
  echo "$(date -u +%H:%M) SHEET $car" >> $S/paints.log
done
echo "$(date -u +%H:%M) PAINTSDONE" >> $S/paints.log
