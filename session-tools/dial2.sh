#!/bin/bash
cd /home/user/wain
while pgrep -f "scratchpad/(short|doors|cabin|pano|yellow|ik).sh" >/dev/null; do sleep 60; done
echo "$(date -u +%H:%M) START dial2" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/dial2.log
python3.13 tools/blender/render_cluster.py --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/cluster-smooth --rpm 4.2 >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/dial2.log.detail 2>&1
echo "$(date -u +%H:%M) DIAL2DONE" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/dial2.log
