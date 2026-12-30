cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; sed 's#rollSpecFor(record).max \* ATTITUDE.rollOver, dive#Number(process.env.DEG) / 57.2958, dive#' repo/tests/demonhunter.mjs > repo/tests/_dh.mjs
for d in 3.41 4.05; do echo "axis .36 at $d: $(DEG=$d ./run.sh tests/_dh.mjs 2>&1 | grep clear | head -1)" >> f-p1b.txt; done; rm repo/tests/_dh.mjs
./run.sh tests/demonhunter.mjs > f-p1-demonhunter.txt 2>&1; echo "demonhunter exit $?" >> f-p1b.txt
./run.sh tests/bodyroll.mjs > f-p1-bodyroll.txt 2>&1; echo "bodyroll exit $?" >> f-p1b.txt; ./run.sh tests/suspension.mjs > f-p1-suspension.txt 2>&1; echo "suspension exit $?" >> f-p1b.txt
JSON=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/roll-after.json ./run.sh /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/measure-roll.mjs > roll-after.txt 2>&1
