"""grid.py <out> <name> <name> <name> <name>: four game pictures on one sheet at their own size."""
import sys
from PIL import Image
S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ingame/"
n=sys.argv[2:]; ims=[Image.open(f"{S}shot-{x}.png").convert("RGB") for x in n]; w,h=ims[0].size; s=Image.new("RGB",(2*w+8,((len(n)+1)//2)*(h+8)-8),(60,60,60))
for k,im in enumerate(ims): s.paste(im,((k%2)*(w+8),(k//2)*(h+8)))
s.save(S+sys.argv[1])
