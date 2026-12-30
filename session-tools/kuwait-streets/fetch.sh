#!/bin/bash
# One POST of the query to Overpass, as the request asked: form field "data", the stated
# User-Agent, a 20 minute limit. A download that worked is never repeated.
cd "$(dirname "$0")"
if [ -s kuwait-osm-raw.json ]; then echo "$(date -u +%H:%M:%S) kuwait-osm-raw.json is already here; not downloading again"; exit 0; fi
try() {
  curl -sS -m 1200 -A "kuwait-render-data/1.0" --data-urlencode "data@query.ql" -o kuwait-osm-raw.json.part \
    -w "HTTP %{http_code} bytes %{size_download} seconds %{time_total}\n" https://overpass-api.de/api/interpreter
  echo "curl exit $?"
}
echo "$(date -u +%H:%M:%S) first try"; out=$(try 2>&1); echo "$out"
if echo "$out" | grep -q "HTTP 000"; then
  # No answer at all (refused or reset before any data): one more try a minute later, then stop.
  echo "$(date -u +%H:%M:%S) no answer; waiting 60 s and trying once more"; sleep 60; out=$(try 2>&1); echo "$out"
fi
# Only a whole answer counts: HTTP 200 and JSON that starts as an Overpass answer does.
if echo "$out" | grep -q "HTTP 200" && [ "$(head -c 1 kuwait-osm-raw.json.part)" = "{" ]; then
  mv kuwait-osm-raw.json.part kuwait-osm-raw.json; echo "$(date -u +%H:%M:%S) saved kuwait-osm-raw.json ($(stat -c %s kuwait-osm-raw.json) bytes)"
else
  echo "$(date -u +%H:%M:%S) no usable answer"; [ -f kuwait-osm-raw.json.part ] && head -c 300 kuwait-osm-raw.json.part | tr '\n' ' ' && echo
fi
echo "$(date -u +%H:%M:%S) END"
