#!/bin/bash
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/wt-trailer2
fuser 3020/tcp >/dev/null 2>&1 || (NEXT_PUBLIC_ASSET_BASE=http://localhost:3020 npx next dev -p 3020 > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer2/dev.log 2>&1 &)
for i in $(seq 1 80); do curl -s -o /dev/null localhost:3020/race && break; sleep 3; done
BASE=http://localhost:3020 TRAILER_CAR=zeta-300-gtr node tools/shots/trailer.mjs --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer2/trailer-new-cars-1080p.mp4 --frames /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer2/frames >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer2/render.log 2>&1
echo "exit $?" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/trailer2/render.log
