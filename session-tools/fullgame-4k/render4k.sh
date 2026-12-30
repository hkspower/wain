#!/bin/bash
# The four 4K views, one at a time, each in its own process. A finished picture is never
# rendered twice, and a picture only counts once it is whole (rendered to a work folder, then moved).
# Start again after a machine restart:  setsid nohup /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/render4k.sh >/dev/null 2>&1 &
cd /home/user/wain
/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr/final.sh      # the eight old-shape cars first (the owner, 22 Dec)
OUT=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/4k; LOG=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/logs/4k.log
SPOT=$(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/4k.spot); AT=$(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/4k.at); VIEWS=$(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/4k.views); EXTRA=$(cat /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/4k.flags 2>/dev/null)
mkdir -p $OUT
if pgrep -f "render_game.py .*--out $OUT/.work" >/dev/null; then echo "$(date -u +%H:%M) already running" >> $LOG; exit 0; fi
for v in $VIEWS; do
  f=$OUT/game-$v.png
  if [ -s "$f" ]; then continue; fi
  echo "$(date -u +%H:%M) START $v" >> $LOG
  rm -rf $OUT/.work-$v
  python3.13 tools/blender/render_game.py --scene /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/$SPOT --at $AT --views $v $EXTRA --out $OUT/.work-$v >> $LOG.detail 2>&1
  rc=$?
  if [ $rc -eq 0 ] && [ -s $OUT/.work-$v/game-$v.png ]; then mv $OUT/.work-$v/game-$v.regions.json $OUT/ 2>/dev/null; mv $OUT/.work-$v/game-$v.png $f; rmdir $OUT/.work-$v 2>/dev/null; echo "$(date -u +%H:%M) DONE $v" >> $LOG
  else echo "$(date -u +%H:%M) FAIL $v rc=$rc" >> $LOG; fi
done
echo "$(date -u +%H:%M) QUEUE END" >> $LOG
