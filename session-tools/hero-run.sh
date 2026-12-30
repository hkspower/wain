#!/bin/bash
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/wt-hero
fuser 3050/tcp >/dev/null 2>&1 || (npx next dev -p 3050 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hero-dev.log 2>&1 &)
for i in $(seq 1 60); do curl -s -o /dev/null localhost:3050/race && break; sleep 3; done
grep -n "localhost:3000" tools/shots/capture.mjs | head -2
