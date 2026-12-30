#!/bin/bash
# r.sh <time> <outdir-name>: one timed preview render, log kept next to the image
W=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad
cd /home/user/wain
O=$W/towers-wf/$2
mkdir -p $O
S=$(date +%s)
timeout 900 python3.13 tools/blender/render_towers.py --glb $W/street-assets/glb/kuwait-towers.glb --out $O --time $1 --preview > $O/$1.log 2>&1
E=$?
echo "exit $E, $(( $(date +%s) - S )) s"
grep -a "^\[towers\]\|Error\|Traceback\|line [0-9]" $O/$1.log | tail -25
