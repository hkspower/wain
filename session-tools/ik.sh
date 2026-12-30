#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/(short|doors|cabin|pano|yellow).sh" >/dev/null; do sleep 60; done
L=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik.log
R="python3.13 tools/blender/render_race.py --road /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/road/glb/road.glb --cars zeta-300-gtr --width 2560 --height 1440 --samples 128 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik"
echo "$(date -u +%H:%M) START ik" >> $L
[ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik/race-profile-brake.png ] || $R --views profile --pitch 2.6 --name brake >> $L.detail 2>&1
[ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik/race-side-sweep.png ] || $R --views side --roll 3.5 --name sweep >> $L.detail 2>&1
[ -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik/race-side-drift.png ] || $R --views side --yaw 24 --name drift >> $L.detail 2>&1
echo "$(date -u +%H:%M) IKDONE" >> $L
