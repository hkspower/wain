#!/bin/bash
# after the page tests, under the same limits, one after the other: the slider proof, then the tests that need no page
M=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/master; until [ -e $M/t-done2 ]; do sleep 10; done
gate() { until [ "$(cut -d. -f1 /proc/loadavg)" -lt 8 ] && [ "$(free -m | awk 'NR==2{print $7}')" -ge 4000 ]; do sleep 20; done; }
: > $M/t-quick.log; cd $M/lab; node serve.mjs 3022 > serve.log 2>&1 & srv=$!; cd $M/lab
gate; timeout 400 node replay.mjs before $M/wav/sl-old slider '{"music":0}' > $M/sl.log 2>&1
gate; timeout 400 node replay.mjs horns $M/wav/sl-new slider '{"music":0}' >> $M/sl.log 2>&1
kill $srv; python3.13 slider.py $M >> $M/t-quick.log 2>&1
cd $M/repo
for t in mastering horns musicmix loudness voices sfxcondition; do
  gate; timeout 300 node --no-warnings --experimental-strip-types --import ./tools/parity/ts-resolve.mjs tests/$t.mjs > $M/q-$t.log 2>&1; echo "$t exit $? $(tail -1 $M/q-$t.log | cut -c1-110)" >> $M/t-quick.log
done
echo finished > $M/t-done3; cat $M/t-quick.log
