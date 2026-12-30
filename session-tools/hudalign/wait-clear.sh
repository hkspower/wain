#!/bin/bash
# Waits until no node test is running, load average is under 8 and at least 4096 MB is available.
end=$((SECONDS+7200))
while [ $SECONDS -lt $end ]; do
  n=$(pgrep -fc '^(node|timeout) .*tests/[^ ]+\.mjs')
  avail=$(free -m | awk '/Mem:/{print $7}')
  load=$(cut -d' ' -f1 /proc/loadavg)
  if [ "$n" = "0" ] && [ "$avail" -ge 4096 ] && awk "BEGIN{exit !($load < 8)}"; then echo "clear: tests=$n avail=${avail}MB load=$load"; exit 0; fi
  sleep 20
done
echo "timed out: tests=$n avail=${avail}MB load=$load"; exit 1
