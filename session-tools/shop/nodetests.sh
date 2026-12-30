D=$(dirname "$(readlink -f "$0")"); cd "$D/repo"; : > ../nodetests.txt; mkdir -p ../nt; export D
one(){ if timeout 240 node --experimental-strip-types --no-warnings --import ./tools/parity/ts-resolve.mjs "$1" > "$D/nt/$(basename "$1").log" 2>&1; then echo "ok   $1"; else echo "FAIL $1"; fi >> ../nodetests.txt; }
export -f one; xargs -P 2 -I{} bash -c 'one {}' < ../nodelist.txt; echo done >> ../nodetests.txt
