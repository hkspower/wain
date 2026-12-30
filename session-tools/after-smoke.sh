#!/bin/bash
while pgrep -f "scratchpad/smoke.sh" >/dev/null; do sleep 30; done
exec /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/short.sh
