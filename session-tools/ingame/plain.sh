#!/bin/bash
# plain.sh <outdir>: every quick test that touches this car, four at a time. Prints one line each.
cd /home/user/wain; S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ingame; O=$S/$1; mkdir -p $O; rm -f $O/*.log $O/summary
one() { t=$1; c=$(grep -P "^$t\t" $S/tests.tsv | cut -f2); timeout 240 bash -c "$c" > $O/$t.log 2>&1; r=$?; echo "$t $([ $r = 0 ] && echo pass || echo "FAIL($r)")" >> $O/summary; }
export -f one; export S O
printf '%s\n' bulbs camera demonmarks driver hoodmark revs sharecard showroom stripes traction tyre-stickers caching accel | xargs -P 4 -I{} bash -c 'one {}'
echo finished >> $O/summary
