cd "$(dirname "$0")"; python3.13 build.py atlas && sed -i 's/^193 stickers in 15 sheets/235 stickers in 17 sheets/' pack/READ-ME.txt && ./pack.sh $1 && node try.mjs $PWD/site $PWD/pv/page; echo RUN2
