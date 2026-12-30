#!/bin/bash
# The dial test again, after its swing check became relative to each car: waits for the nitrous run, then runs alone.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; LOG=$S/deploy/fix-tests.log
until ! pgrep -f "fix-tests.sh" >/dev/null; do sleep 10; done
cd /home/user/wain; a=$(date +%s)
timeout 1500 node tests/tach.mjs > $S/deploy/fix-tach2.log 2>&1; echo "tach2 exit $? $(( $(date +%s) - a )) s" >> $LOG
echo "TACH-RERUN DONE" >> $LOG
