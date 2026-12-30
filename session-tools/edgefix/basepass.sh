#!/bin/bash
cd /home/user/wain
curl -s -o /dev/null --max-time 300 http://localhost:3000/race
timeout 900 npm run test:taillights > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/edgefix/taillights_base.log 2>&1; echo "taillights rc=$?" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/edgefix/basepass.txt
mkdir -p /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/standalone_base
OUT=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/standalone_base VIEWS=side,quarter timeout 1700 node /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/car-views.mjs > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/standalone_base/run.log 2>&1; echo "render rc=$?" >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/edgefix/basepass.txt
echo DONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/edgefix/basepass.txt
