#!/bin/bash
# Waits for the first-pass rear render (pid 27779) to end, sets its picture aside as the 4K
# calibration frame, then starts the queue: front, side, wide-back, rear again, hero, wide.
F=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k
while kill -0 27779 2>/dev/null; do sleep 5; done
mkdir -p $F/4k-first
if [ -s $F/4k/.work-rear/game-rear.png ]; then mv $F/4k/.work-rear/game-rear.png $F/4k-first/game-rear.png; echo "$(date -u +%H:%M) DONE rear (first pass, set aside in 4k-first)" >> $F/logs/4k.log
else echo "$(date -u +%H:%M) first-pass rear ended without a picture" >> $F/logs/4k.log; fi
rm -rf $F/4k/.work-rear
exec $F/render4k.sh
