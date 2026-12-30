#!/bin/bash
# node runner used for every script here
cd /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll/${ROOT:-repo}
exec node --experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs "$@"
