cd "$(dirname "$0")"; python3.13 gen.py && python3.13 build.py png && for j in 0 1 2; do node shoot.mjs png$j.json & done; wait; echo RUN1
