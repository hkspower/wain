#!/bin/bash
# btest.sh <root: repo|orig> <port> <test>...: browser tests one at a time against my own server
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; R=$1; P=$2; shift 2
cd $B/$R; mkdir -p tests/_p; export CHROME_PATH=/opt/pw-browsers/chromium
[ -e "$CHROME_PATH" ] && [ -d "$CHROME_PATH" ] && CHROME_PATH=$(ls /opt/pw-browsers/chromium-*/real/chrome-linux64/chrome | head -1)
for t in "$@"; do
  if [ "$t" = shots ]; then (cd $B; timeout 2400 node shots.mjs > shots.log 2>&1; echo "shots exit $?" >> b-summary.txt); continue; fi
  a=$(free -m | awk '/Mem/{print $7}'); n=0
  while [ $a -lt 2600 ] && [ $n -lt 40 ]; do sleep 15; n=$((n+1)); a=$(free -m | awk '/Mem/{print $7}'); done
  sed "s#localhost:3000#localhost:$P#g; s#from \"\\./#from \"../#g; s#\"\\.\\./src#\"../../src#g" tests/$t.mjs | sed "s/120000/900000/g" > tests/_p/$t.mjs
  s=$(date +%s); timeout 3000 node --experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs tests/_p/$t.mjs > $B/b-$R-$t.log 2>&1; r=$?
  echo "$R $t exit $r in $(( $(date +%s) - s )) s (mem before $a)" >> $B/b-summary.txt
done
rm -rf tests/_p; echo "$R done: $*" >> $B/b-summary.txt
