#!/bin/bash
cd /home/user/wain
L=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/queue.log
step() { echo "$(date -u +%H:%M) START $1" >> $L; shift; "$@" >> $L.detail 2>&1; echo "$(date -u +%H:%M) END exit $?" >> $L; }
step bumpers python3.13 tools/blender/render_cars.py --shot frontbumper --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/frontbumpers --width 1920 --height 1080 --samples 128
step carlights-tail python3.13 tools/blender/render_cars.py --only zeta-300-gtr --shot tail --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/car-lights --width 2560 --height 1440 --samples 128
step carlights-grille python3.13 tools/blender/render_cars.py --only zeta-300-gtr --shot grille --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/car-lights --width 2560 --height 1440 --samples 128
step signs python3.13 tools/blender/render_signs.py --glb /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street/signs/glb/signs.glb --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/signs-all --views line,close --samples 128
step dial python3.13 tools/blender/render_cluster.py --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/cluster-final --rpm 4.2
step race python3.13 tools/blender/render_race.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street/road/glb/road.glb --cars black-demon,zeta-300-gtr --views front,rear,side --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/race --width 2560 --height 1440 --samples 96
for c in $(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street/ids.txt); do
  [ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street/$c/race-rear.png ] && continue
  step rear-$c python3.13 tools/blender/render_race.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street/road/glb/road.glb --cars $c --views rear --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rear-street/$c --width 2560 --height 1440 --samples 96
done
step softcars python3.13 tools/blender/render_cars.py --glb-dir press/renders/glb --cars press/renders/cars.json --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/cars-17-soft --width 2560 --height 1440 --samples 256 --soften 0.04
echo "$(date -u +%H:%M) ALLDONE" >> $L
