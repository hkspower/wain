#!/bin/bash
# run.sh <log> <command...>: one render of this set at a time, and only with 3 GB to spare
exec 9>/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/tl/lock; flock 9
while [ $(free -m | awk 'NR==2{print $7}') -lt 3000 ]; do sleep 4; done
L=$1; shift; cd /home/user/wain; nice -n 10 "$@" > $L 2>&1 9>&-; echo "rc $?" >> $L
