#!/bin/bash
# run.sh <script> args... : node with the game's TypeScript resolution, from the copy
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/carpower/repo
exec node --no-warnings --experimental-strip-types --import ./tools/parity/ts-resolve.mjs "$@"
