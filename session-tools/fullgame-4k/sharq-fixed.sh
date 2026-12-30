#!/bin/bash
# Re-export the Sharq street from the fixed build (port 3014), once the tests have reached TACH-RERUN DONE, under the team's browser lock.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; cd /home/user/wain
until grep -q "TACH-RERUN DONE" $S/deploy/fix-tests.log 2>/dev/null; do sleep 20; done
echo "$(date -u +%H:%M:%S) WAIT for the browser lock" > $S/fullgame-4k/sharq-fixed.log
$S/deploy/browser-turn.sh "street-export" bash -c 'echo "$(date -u +%H:%M:%S) START export" >> '$S'/fullgame-4k/sharq-fixed.log; timeout 2400 node tools/shots/.export-scene-fixed.mjs --out '$S'/fullgame-4k/sharq-fixed --s 420 --radius 450 --far 1600 >> '$S'/fullgame-4k/sharq-fixed.log 2>&1; echo "$(date -u +%H:%M:%S) END export exit $?" >> '$S'/fullgame-4k/sharq-fixed.log'
rm -f tools/shots/.export-scene-fixed.mjs
