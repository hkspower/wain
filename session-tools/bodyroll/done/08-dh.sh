cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; for r in orig repo; do ROOT=$r ./run.sh tests/rigsync.mjs > f-$r-rigsync.txt 2>&1; echo "$r rigsync exit $?" >> f-p1b.txt; done
sed 's#rollSpecFor(record, false).max \* ATTITUDE.rollOver, dive#Number(process.env.DEG) / 57.2958, dive#' repo/tests/demonhunter.mjs > repo/tests/_dh.mjs
for d in 3 3.2 3.4 3.7 4; do echo "$d: $(DEG=$d ./run.sh tests/_dh.mjs 2>&1 | grep clear | head -1)" >> f-p1b.txt; done; rm repo/tests/_dh.mjs
./run.sh tests/demonhunter.mjs > f-p1-demonhunter.txt 2>&1; echo "demonhunter exit $?" >> f-p1b.txt
