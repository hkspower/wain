#!/bin/bash
# stops only my dev server: next processes whose folder is inside mine
B=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll
for p in $(pgrep -f "next"); do c=$(readlink /proc/$p/cwd 2>/dev/null); a=$(tr '\0' ' ' < /proc/$p/cmdline 2>/dev/null); case "$c" in $B/*) case "$a" in *next*) kill $p 2>/dev/null && echo "stopped my $p ${a:0:60}";; esac;; esac; done
