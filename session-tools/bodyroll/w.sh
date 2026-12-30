#!/bin/bash
# waits up to 55 s for the gate log to move
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; n=$(wc -l < $B/gate.log); for i in $(seq 1 11); do sleep 5; [ $(wc -l < $B/gate.log) -gt $n ] && break; done; tail -4 $B/gate.log; cut -d' ' -f1-3 /proc/loadavg; ls $B/jobs | tr '\n' ' '
