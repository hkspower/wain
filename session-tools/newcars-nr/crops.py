"""Full-size pieces of a finished still on one sheet: crops.py <id> x,y x,y x,y x,y (centres as shares of the frame)."""
import sys
from PIL import Image
N="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/newcars-nr"
im=Image.open(f"{N}/final/{sys.argv[1]}-hero.png").convert("RGB"); W,H=im.size; w,h=900,560; s=Image.new("RGB",(2*w+8,2*h+8),(60,60,60))
for k,c in enumerate(sys.argv[2:6]):
    x,y=[float(v) for v in c.split(",")]; x0=min(max(int(x*W-w/2),0),W-w); y0=min(max(int(y*H-h/2),0),H-h); s.paste(im.crop((x0,y0,x0+w,y0+h)),((k%2)*(w+8),(k//2)*(h+8)))
s.save(f"{N}/crops-{sys.argv[1]}.png")
