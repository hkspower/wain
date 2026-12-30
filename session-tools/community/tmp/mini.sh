#!/bin/bash
echo 0 > /proc/self/autogroup 2>/dev/null
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/community/mini && NODE_OPTIONS=--max-old-space-size=900 NEXT_TELEMETRY_DISABLED=1 timeout 900 node node_modules/next/dist/bin/next build --no-lint > build.log 2>&1; echo "exit $?" >> build.log
