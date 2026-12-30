from beasts import *
import json
b=f'<g transform="translate(20 10)">{falcon_head()[0]}</g><g transform="translate(540 40)">{demon()[0]}</g><g transform="translate(1080 40)">{demon(BONE)[0]}</g><g transform="translate(40 620)">{speed_falcon(1000)[0]}</g>'
open("t.svg","w").write(svg(1620,1140,b,"t")); json.dump([{"svg":"t.svg","png":"t.png","w":1500,"h":1056,"bg":"#5f7f8c"}],open("t.json","w"))
