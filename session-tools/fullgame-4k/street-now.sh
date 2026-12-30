#!/bin/bash
# The street set (the owner, 23 Dec): front in the cars' own colours, then the front in white and in black, then the other five views.
# Start again after a restart:  setsid nohup /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/street-now.sh >/dev/null 2>&1 &
cd /home/user/wain; F=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k; OUT=$F/4k; LOG=$F/logs/4k.log; mkdir -p $OUT
while pgrep -f "render_game.py --scene .*--out $OUT/.work" >/dev/null; do sleep 5; done
keep() { if [ -s $OUT/.work-$1/game-$2.png ]; then mv $OUT/.work-$1/game-$2.regions.json $OUT/game-$1.regions.json 2>/dev/null; mv $OUT/.work-$1/game-$2.png $OUT/game-$1.png; echo "$(date -u +%H:%M) DONE $1" >> $LOG; fi; rm -rf $OUT/.work-$1; }
[ -s $OUT/game-front.png ] || keep front front
shot() { [ -s $OUT/game-$1.png ] && return; echo "$(date -u +%H:%M) START $1" >> $LOG; rm -rf $OUT/.work-$1; python3.13 tools/blender/render_game.py --scene $F/sharq --at $(cat $F/4k.at) --views $2 --paint $3 --glb-dir $F/cars2/glb --out $OUT/.work-$1 >> $LOG.detail 2>&1; keep $1 $2; }
shot front front own
shot front-white front white
shot front-black front black
for v in hero side wide-back rear wide; do shot $v $v own; done
shot hero-white hero white
shot hero-black hero black
echo "$(date -u +%H:%M) QUEUE END" >> $LOG
