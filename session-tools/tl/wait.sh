#!/bin/bash
# wait.sh <seconds> : returns when one of my pictures appears that was not there at the start, or time is up
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad
list() { ls $S/{towers,sky}/{final,p*,a*}/*.png $S/{backfire,exhaustshot,glassshot,lightshot,rimshot,tireshot}/{final,p*}/*.png 2>/dev/null | sort; }
a=$(list); end=$(( $(date +%s) + $1 ))
while [ $(date +%s) -lt $end ]; do b=$(list); [ "$a" != "$b" ] && break; sleep 4; done
sleep 2; comm -13 <(echo "$a") <(list) | sed "s#$S/#NEW #"; date -u +%T; tail -3 $S/turns.log | cut -c1-70
