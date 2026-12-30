#!/bin/bash
# fullrace once more after the others: its first try only timed out opening the page while the dev server was still compiling it
while ! grep -q "^END" /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/merge/results.txt; do sleep 10; done
cd /home/user/wain; a=$(date +%s); timeout 1500 node tests/fullrace.mjs > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/merge/logs/fullrace2.log 2>&1; echo "fullrace-again exit $? $(( $(date +%s) - a )) s" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/merge/results.txt; echo ALLDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/merge/results.txt
