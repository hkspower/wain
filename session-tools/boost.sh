#!/bin/bash
# boost.sh <pattern> <nice>: this run and everything it started, ahead of (or behind) the rest
kids() { for c in $(pgrep -P $1); do echo $c; kids $c; done; }
for r in $(pgrep -f "$1"); do for p in $r $(kids $r); do echo $2 > /proc/$p/autogroup 2>/dev/null; renice -n $2 -p $p >/dev/null 2>&1; done; done
