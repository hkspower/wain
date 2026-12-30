#!/bin/bash
cd /home/user/wain
L=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/short.log
echo "$(date -u +%H:%M) START dial" >> $L
[ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/cluster-final/cluster-angle.png ] || python3.13 tools/blender/render_cluster.py --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/cluster-final --rpm 4.2 >> $L.detail 2>&1
echo "$(date -u +%H:%M) START smoke" >> $L
[ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke-full/smoke-zeta-300-gtr.png ] || python3.13 tools/blender/render_smoke.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/road/glb/road.glb --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/smoke-full >> $L.detail 2>&1
echo "$(date -u +%H:%M) START bumpers" >> $L
python3.13 tools/blender/render_cars.py --shot frontbumper --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/frontbumpers --width 1920 --height 1080 --samples 128 >> $L.detail 2>&1
echo "$(date -u +%H:%M) START rims" >> $L
python3.13 tools/blender/render_cars.py --wheel 60,10,1.6 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/rims --width 1920 --height 1080 --samples 128 >> $L.detail 2>&1
echo "$(date -u +%H:%M) SHORTDONE" >> $L
