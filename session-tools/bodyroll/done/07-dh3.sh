cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; ./run.sh tests/demonhunter.mjs > f-p1-demonhunter.txt 2>&1; echo "demonhunter exit $?" >> f-p1c.txt
for t in bodyroll suspension; do ./run.sh tests/$t.mjs > f-p1-$t.txt 2>&1; echo "$t exit $?" >> f-p1c.txt; done
JSON=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/roll-after.json ./run.sh /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/measure-roll.mjs > roll-after.txt 2>&1; echo measured >> f-p1c.txt
