#!/bin/bash
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/wt-trailer
fuser 3000/tcp >/dev/null 2>&1 || (npx next dev -p 3000 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer/dev.log 2>&1 &)
for i in $(seq 1 60); do curl -s -o /dev/null localhost:3000/race && break; sleep 3; done
node tools/shots/trailer.mjs --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer/trailer-1080p.mp4 --frames /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer/frames-1080p >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer/render.log 2>&1
echo "exit $?" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer/render.log
