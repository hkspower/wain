#!/bin/bash
# The same browser tests on yesterday's code (port 3001), after the running set: which failures are old?
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ingame; B=$S/before; O=$S/browser0; mkdir -p $O; rm -f $O/*; export CHROME_PATH=/opt/pw-browsers/chromium S B O
one() { cd $B; t=$1; c=$(grep -P "^$t\t" $S/browser.tsv | cut -f2); a=$(date +%s); timeout 1500 bash -c "$c" > $O/$t.log 2>&1; r=$?; echo "$t $([ $r = 0 ] && echo pass || echo "FAIL($r)") $(( $(date +%s) - a )) s" >> $O/summary; }
export -f one
while pgrep -f "browser.sh browser1" >/dev/null; do sleep 3; done
printf '%s\n' "$@" | xargs -P 2 -I{} bash -c 'one {}'
echo finished >> $O/summary
