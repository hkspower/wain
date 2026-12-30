#!/bin/bash
# browser.sh <outdir>: the browser tests that drive the default car, two at a time, one line each in <outdir>/summary.
cd /home/user/wain; S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ingame; O=$S/$1; mkdir -p $O; rm -f $O/*.log $O/summary; export CHROME_PATH=/opt/pw-browsers/chromium
one() { t=$1; c=$(grep -P "^$t\t" $S/browser.tsv | cut -f2); a=$(date +%s); timeout 1500 bash -c "$c" > $O/$t.log 2>&1; r=$?; echo "$t $([ $r = 0 ] && echo pass || echo "FAIL($r)") $(( $(date +%s) - a )) s" >> $O/summary; }
export -f one; export S O
while pgrep -f "tests/demon.mjs" >/dev/null; do sleep 3; done
cut -f1 $S/browser.tsv | xargs -P 2 -I{} bash -c 'one {}'
echo finished >> $O/summary
