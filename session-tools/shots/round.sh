#!/bin/bash
# The website pictures in small sessions, one after another: round.sh <out> <width>; a picture already there is kept, a session that dies is tried once more
cd /home/user/wain; until curl -s -o /dev/null http://127.0.0.1:3014/race; do sleep 3; done
for try in 1 2; do for g in "night rain" "towers towersday" "city drift" "coast love" "station ring" "dawn"; do need=""; for n in $g; do [ -s $1/$n.png ] || need="$need $n"; done; [ -z "$need" ] && continue
  while [ $(free -m | awk 'NR==2{print $7}') -lt 2500 ]; do sleep 5; done
  timeout 1500 node tools/shots/site-shots.mjs $need --base http://127.0.0.1:3014 --out $1 --w $2 >> $1.log 2>&1; done; done; echo ROUND END >> $1.log
