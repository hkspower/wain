#!/bin/bash
# The changed files only, paths relative to the project.
P=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/carpower; cd $P/repo; rm -f $P/carpower-changed-files.zip
F="src/game/carpower.ts src/game/engines.ts src/game/gears.ts src/game/accel.ts src/game/revs.ts src/game/brakes.ts src/game/engine.ts src/game/mods.ts src/game/api.ts tests/carpower.mjs tests/lib/pull.mjs tests/gas.mjs tests/launch.mjs tests/physics.mjs tests/README.md package.json"
python3 - "$P/carpower-changed-files.zip" $F <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z:
    for f in sys.argv[2:]: z.write(f, f)
    print(len(z.namelist()), "files")
PY
diff -ru --label a --label b /dev/null /dev/null; (for f in $F; do diff -u --label "a/$f" --label "b/$f" $([ -f /home/user/wain/$f ] && echo /home/user/wain/$f || echo /dev/null) $f; done) > $P/carpower.patch; wc -l $P/carpower.patch
