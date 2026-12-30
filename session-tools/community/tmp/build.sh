#!/bin/bash
echo 19 > /proc/self/autogroup 2>/dev/null
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/community/repo && NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_ASSET_BASE=https://www.nightracergame.com NODE_ENV=production nice -n 19 node_modules/.bin/next build > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/community/tmp/build.log 2>&1; echo "exit $?" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/community/tmp/build.log
