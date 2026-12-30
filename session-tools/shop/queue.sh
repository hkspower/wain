#!/bin/bash
# One job at a time. Each waits for load under 13 and 4 GB free. Log: queue.log
D=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop; cd $D/repo; L=$D/queue.log
R="node --experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs"
gate(){ while :; do l=$(awk '{print int($1)}' /proc/loadavg); a=$(free -m | awk 'NR==2{print $7}'); [ $l -lt 13 ] && [ $a -ge 4096 ] && return; sleep 15; done; }
job(){ n=$1; shift; grep -q "^$n exit 0" $L 2>/dev/null && return; gate; "$@" > $D/nt/q-$n.log 2>&1; echo "$n exit $?  $(date -u +%H:%M)" >> $L; }
turn(){ until grep -q 'TACH-RERUN DONE' $D/../deploy/fix-tests.log && grep -qi 'body\|roll' $D/../deploy/browser-turns.log 2>/dev/null; do sleep 20; done; }
web(){ n=$1; pg=$2; lim=$3; shift 3; grep -q "^$n exit 0" $L 2>/dev/null && return; turn; echo "$n waiting for the lock $(date -u +%H:%M)" >> $L; $D/../deploy/browser-turn.sh shop $D/browserjob.sh $pg timeout $lim "$@" > $D/nt/q-$n.log 2>&1; echo "$n exit $?  $(date -u +%H:%M)" >> $L; }
job types timeout 900 npx tsc --noEmit -p .
job brakepads timeout 300 $R tests/brakepads.mjs
job notes python3 $D/notes.py
job modshop timeout 900 $R tests/modshop.mjs
for t in braking traction turbos bulbs handlingrating launch drivetrain shop showroom pads; do job $t timeout 600 $R tests/$t.mjs; done
job parts node scripts/check-catalogue.mjs; job arabic npm run -s check:arabic:type; job ui npm run -s check:ui
[ "$1" = part2 ] || { echo "part 1 done" >> $L; exit; }
web rtl shoptest 400 node $D/rtl.mjs
[ "$2" = go ] || { echo "part 2 done" >> $L; exit; }
web keys shoptest 900 node $D/keys.mjs
cp $D/../shopmods/png/*.webp $D/repo/public/images/parts/ 2>/dev/null
web shots shoptest 900 env DSF=2 STEPS="performance:engine::engine-v8-57,performance:pads::pads-track,performance:all:best,style:paint,style:rims,style:horn" node $D/shot.mjs final
web ingame race 1200 node $D/ingame.mjs
echo "queue done" >> $L
