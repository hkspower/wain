#!/bin/bash
# One browser at a time for the whole team. Usage: browser-turn.sh <name> <command...>
# Takes the lock (a directory), runs the command, releases it. Waits while another job holds it.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad
NAME="$1"; shift
until mkdir "$S/deploy/browser.lock" 2>/dev/null; do sleep 15; done
echo "$NAME $(date -u +%T)" > "$S/deploy/browser.lock/owner"
"$@"; RC=$?
rm -rf "$S/deploy/browser.lock"
echo "$NAME exit $RC $(date -u +%T)" >> "$S/deploy/browser-turns.log"
exit $RC
