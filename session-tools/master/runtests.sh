#!/bin/bash
# One job at a time, and only with load under 8 and 4 GB free (seen twice, 15 s apart).
M=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/master; cd $M/repo; export BASE=http://localhost:3021
ok() { [ "$(cut -d. -f1 /proc/loadavg)" -lt 8 ] && [ "$(free -m | awk 'NR==2{print $7}')" -ge 4000 ]; }
one() { # <log> <test>
  until ok && sleep 15 && ok; do sleep 20; done
  echo "$(date -u +%T) $2: load $(cut -d' ' -f1 /proc/loadavg), $(free -m | awk 'NR==2{print $7}') MB free" >> $M/t-queue.log
  node node_modules/next/dist/bin/next start -p 3021 > $M/start.log 2>&1 & srv=$!
  for i in $(seq 1 30); do curl -s -o /dev/null --max-time 5 $BASE/race && break; sleep 1; done
  timeout 1500 node $2 > $1 2>&1; echo "exit $?" >> $1
  kill $srv; wait $srv 2>/dev/null
}
rm -f $M/t-done2; : > $M/t-queue.log
one $M/t-audio2.log tests/_m_audio.mjs
one $M/t-menu.log tests/menusounds.mjs
one $M/t-radio.log tests/_m_radio.mjs
echo finished > $M/t-done2; cat $M/t-queue.log; tail -n 3 $M/t-audio2.log $M/t-menu.log $M/t-radio.log
