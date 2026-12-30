import sys; from PIL import Image
f,o,w,h,*p=sys.argv[1:]; im=Image.open(f); w,h=int(w),int(h); s=Image.new("RGB",(w*len(p),h))
for i,q in enumerate(p): x,y=map(int,q.split(",")); s.paste(im.crop((x,y,x+w,y+h)),(i*w,0))
s.save(o,quality=92); print(im.size)
