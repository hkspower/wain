#!/bin/bash
# The new cars at 4K, one at a time, each in its own process; a finished picture is never made twice.
# When the cars are done, the 4K street queue follows. Start again after a machine restart:
#   setsid nohup /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/final.sh >/dev/null 2>&1 &
cd /home/user/wain; LOG=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/logs/final.log
if [ "$(pgrep -fc "^/bin/bash /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/final.sh")" -gt 1 ]; then echo "$(date -u +%H:%M) already running" >> $LOG; exit 0; fi
for c in zeta-300-gtr zeta-300 kaiju-r sahara-v12 falcon-720 hawally-2t sharq-hatch jahra-pickup truck; do
  [ -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/final/$c-hero.png ] && continue
  echo "$(date -u +%H:%M) START $c" >> $LOG
  python3.13 tools/blender/render_flagship.py --dir /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr --only $c --samples 96 --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/final >> $LOG.detail 2>&1
  if [ -s /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr/final/$c-hero.png ]; then echo "$(date -u +%H:%M) DONE $c" >> $LOG; else echo "$(date -u +%H:%M) FAIL $c" >> $LOG; fi
done
echo "$(date -u +%H:%M) CARS END, street queue next" >> $LOG
exec /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/render4k.sh
