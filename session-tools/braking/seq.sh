#!/bin/bash
# seq.sh <root> <outdir> <test>...: browser tests one after another, one summary line each.
R=$1; O=$2; shift 2; mkdir -p $O; cd $R; export CHROME_PATH=/opt/pw-browsers/chromium
for t in "$@"; do c=$(node -e 'const p=require("./package.json");process.stdout.write(p.scripts["test:"+process.argv[1]]??"node tests/"+process.argv[1]+".mjs")' $t); a=$(date +%s); timeout 1500 bash -c "$c" > $O/$t.log 2>&1; r=$?; echo "$t $([ $r = 0 ] && echo pass || echo "FAIL($r)") $(( $(date +%s) - a )) s" >> $O/summary; done; echo finished >> $O/summary
