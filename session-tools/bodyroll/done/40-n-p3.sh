cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; python3 stage/mkp3.py
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll; cp repo/tests/lib/*.mjs p3/tests/lib/; for t in physics mods dynamics motion; do timeout 900 ./nt.sh p3 $t > n-p3-$t.log 2>&1; echo "p3 $t exit $?" >> n-sum.txt; done
