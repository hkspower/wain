#!/bin/bash
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ingame; B=$S/before; O=$S/browser0; export CHROME_PATH=/opt/pw-browsers/chromium
while ! grep -q finished $O/summary 2>/dev/null; do sleep 4; done
cd $B; a=$(date +%s); timeout 1500 node tests/fullrace.mjs > $O/fullrace.log 2>&1; r=$?; echo "fullrace $([ $r = 0 ] && echo pass || echo "FAIL($r)") $(( $(date +%s) - a )) s" >> $O/summary; echo finished2 >> $O/summary
