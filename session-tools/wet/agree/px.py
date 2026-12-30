from PIL import Image
S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shots/t2/"
def med(im,x,y,r=6):
    px=[im.getpixel((i,j))[:3] for i in range(x-r,x+r+1) for j in range(y-r,y+r+1) if 0<=i<im.width and 0<=j<im.height]
    return tuple(round(sum(c[k] for c in px)/len(px)) for k in range(3))
a=Image.open(S+"rain.png").convert("RGB")
for p in [(60,320),(100,400),(200,500),(330,500),(385,470),(400,420),(430,500),(500,450),(570,420),(700,400),(700,500),(860,360),(900,500),(930,360),(640,300),(760,300)]: print("rain",p,med(a,*p,3))
for n in ["rain","coast"]:
    b=Image.open("/home/user/wain/press/shots/%s.png"%n).convert("RGB")
    print(n,[ (p,med(b,*p)) for p in [(400,700),(560,700),(800,540),(1100,700),(1200,800),(700,480),(900,430)]])
