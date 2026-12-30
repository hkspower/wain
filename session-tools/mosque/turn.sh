# One mosque render at a time, lowest priority, started only while 3 GB is available, and stopped if it falls under 1.2 GB.
S=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad
free_mb() { free -m | awk 'NR==2 {print $7}'; }
exec 9> $S/mosque/lock; flock 9
until [ "$(free_mb)" -ge 3072 ]; do sleep 5; done
date -u +"turn at %H:%M, $(free_mb) MB available"; cd /home/user/wain; nice -n 15 "$@" 9>&- & P=$!
while kill -0 $P 2>/dev/null; do m=$(free_mb); if [ "$m" -lt 1200 ]; then echo "stopped: only $m MB available"; kill $P; break; fi; sleep 3; done; wait $P; echo "exit $?"
