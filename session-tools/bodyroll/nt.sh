#!/bin/bash
# nt.sh <root> <test>: a browser test run against the engine in node
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/$1
exec node --no-experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs --import ./tests/lib/ts-loader-on.mjs --import ../shim/on.mjs tests/$2.mjs
