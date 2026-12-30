#!/bin/bash
# quiet waiter: up to 55 s, one line
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; n=$(wc -l < $B/gate.log); for i in $(seq 1 11); do sleep 5; [ $(wc -l < $B/gate.log) -gt $n ] && break; done; echo "$(date +%T) load $(cut -d' ' -f1-2 /proc/loadavg) | $(tail -1 $B/gate.log | cut -c1-60) | $(tail -1 $B/../deploy/fix-tests.log)"
