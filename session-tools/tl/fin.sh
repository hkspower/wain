#!/bin/bash
# fin.sh <log> <command...>: a full-size one; they queue behind each other, with 3 GB to spare
exec 8>/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/tl/finlock; flock 8
while pgrep -f "render_towers.py.*towers/final" >/dev/null; do sleep 3; done
while [ $(free -m | awk 'NR==2{print $7}') -lt 3000 ]; do sleep 4; done
L=$1; shift; cd /home/user/wain; nice -n 10 "$@" > $L 2>&1 8>&-; echo "rc $?" >> $L
