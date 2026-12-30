#!/bin/bash
# Two Blender renders at a time: one test picture (somebody waits to look at it) and one final; the others are held (SIGSTOP) until their turn.
# Order inside each: HUD objects and map, scenes and parts, mosque, shop mods, street set and what follows. The one already running keeps its turn.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad; LOG=$S/turns.log; PAT="^(/[^ ]*/)?python3.13 .*tools/blender/"
rank() { case "$1" in *render_hud_objects*|*render_minimap*) echo 1;; *render_towers*|*render_sky*|*render_lights*|*render_rims*|*render_tires*|*render_backfire*|*render_exhaust*|*render_glass*|*render_signs*|*render_reflection*|*render_street*|*render_extra*) echo 2;; *mosque*) echo 3;; *render_mods*|*render_walls*) echo 4;; *render_game.py*) echo 5;; *) echo 6;; esac; }
name() { tr '\0' ' ' < /proc/$1/cmdline 2>/dev/null | grep -o 'render_[a-z_]*\.py.*' | cut -c1-70; }
trap 'for p in $(pgrep -f "$PAT"); do kill -CONT $p; done; exit' TERM INT
lp=""; lf=""
while :; do
  bp=""; rp=99; bf=""; rf=99
  for p in $(pgrep -f "$PAT"); do
    a=$(tr '\0' ' ' < /proc/$p/cmdline 2>/dev/null) || continue; [ -n "$a" ] || continue; r=$(( $(rank "$a") * 2 + 1 ))
    case "$a" in *--preview*) [ "$p" = "$lp" ] && r=0; [ $r -lt $rp ] && { bp=$p; rp=$r; };; *) [ "$p" = "$lf" ] && r=$(( r - 1 )); [ $r -lt $rf ] && { bf=$p; rf=$r; };; esac
  done
  for p in $(pgrep -f "$PAT"); do if [ "$p" = "$bp" ] || [ "$p" = "$bf" ]; then echo -4 > /proc/$p/autogroup; renice -n 0 -p $p >/dev/null; kill -CONT $p; else kill -STOP $p; fi; done 2>/dev/null
  [ -n "$bp" ] && [ "$bp" != "$lp" ] && echo "$(date -u +%H:%M:%S) test:  $(name $bp)" >> $LOG; [ -n "$bf" ] && [ "$bf" != "$lf" ] && echo "$(date -u +%H:%M:%S) final: $(name $bf)" >> $LOG; lp=$bp; lf=$bf
  for p in $(pgrep -f "tests/.*\.mjs|site-shots.mjs|next dev|next-server|chrome-linux64/chrome|google-chrome"); do echo -4 > /proc/$p/autogroup; done 2>/dev/null
  sleep 5
done
