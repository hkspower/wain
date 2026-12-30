#!/bin/bash
# One heavy job at a time, each started only when load is below 8 and 4 GB is free.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/demo
R=$S/repo
L=$S/logs
wait_quiet() {
  while true; do
    l=$(cut -d' ' -f1 /proc/loadavg | cut -d. -f1)
    a=$(free -m | awk '/Mem:/{print $7}')
    if [ "$l" -lt 8 ] && [ "$a" -ge 4096 ]; then return; fi
    sleep 20
  done
}
cd "$R" || exit 1

wait_quiet
{ echo "tsc start $(date -u +%T) load $(cat /proc/loadavg)"; ./node_modules/.bin/tsc --noEmit -p . 2>&1; echo "tsc exit $?"; } > "$L/tsc.log"

for t in shop quests community distance names showroom crews; do
  wait_quiet
  { echo "== $t $(date -u +%T)"; timeout 900 node --experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs "tests/$t.mjs" 2>&1; echo "$t exit $?"; } >> "$L/node-tests.log"
done

wait_quiet
if ss -ltn | grep -q ":3091 "; then echo "port 3091 busy, not starting" > "$L/dev-status.log"; exit 1; fi
setsid env NEXT_TELEMETRY_DISABLED=1 ./node_modules/.bin/next dev -p 3091 > "$L/dev.log" 2>&1 &
DEV=$!
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 1200 http://localhost:3091/demo)
echo "dev /demo $code $(date -u +%T)" > "$L/dev-status.log"

wait_quiet
CHROME_PATH=/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome SITE=http://localhost:3091 SHOTS="$S/shots" timeout 3000 node tests/demo.mjs > "$L/demo-test.log" 2>&1
echo "demo exit $?" >> "$L/demo-test.log"

kill -- -"$DEV" 2>/dev/null
echo "done $(date -u +%T)" > "$L/pipeline.done"
