#!/bin/bash
# seq.sh <outdir> <test>...: browser tests one after another, one line each.
cd /home/user/wain; S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ingame; O=$S/$1; shift; mkdir -p $O; rm -f $O/summary; export CHROME_PATH=/opt/pw-browsers/chromium
for t in "$@"; do c=$(grep -P "^$t\t" $S/browser.tsv | head -1 | cut -f2); a=$(date +%s); timeout 1500 bash -c "$c" > $O/$t.log 2>&1; r=$?; echo "$t $([ $r = 0 ] && echo pass || echo "FAIL($r)") $(( $(date +%s) - a )) s" >> $O/summary; done; echo finished >> $O/summary
