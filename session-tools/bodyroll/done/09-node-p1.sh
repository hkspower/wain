cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/repo; (npx tsc --noEmit -p . ; echo "tsc exit $?") > ../f-p1-tsc.txt 2>&1
rm -f ../f-p1.txt; for t in bodyroll suspension motion-parity demonhunter camera handlingrating driver aero crash braking gas traction accel launch drivetrain showroom weather shifthand rigsync standin parity; do timeout 300 ../run.sh tests/$t.mjs > ../f-p1-$t.txt 2>&1; echo "$t exit $?" >> ../f-p1.txt; done
for s in check-unity-sync check-unreal-sync check-catalogue check-structure check-english; do timeout 200 node scripts/$s.mjs > ../f-p1-$s.txt 2>&1; echo "$s exit $?" >> ../f-p1.txt; done
rm -f /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/repo/unity
