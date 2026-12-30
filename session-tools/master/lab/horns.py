import sys,glob,os; M=sys.argv[1]; sys.path.insert(0,M+"/lab"); import measure as m, numpy as np
from PIL import Image, ImageDraw
D=sys.argv[2]; ids=["single","beep","twin","deep","sport","classic","gulf3","trumpets","zaffa","air","airlong","demon"]; im=Image.new("RGB",(1500,12*110),(12,14,20)); d=ImageDraw.Draw(im); print("horn       hold: loudest 0.4 s / true peak   tap: heard for / loudest 0.4 s    strongest notes (Hz)     click at the ends")
for r,i in enumerate(ids):
    h=m.read(f"{D}/{i}-hold.wav"); t=m.read(f"{D}/{i}-tap.wav"); L=lambda x: m.L(m.blocks(m.kw(x),.4,.02)).max(); a=np.where(abs(t.mean(1))>.01*abs(t).max())[0]; s=h[9600:9600+48000].mean(1)*np.hanning(48000); X=np.abs(np.fft.rfft(s)); X[:40]=0; pk=[]; Y=X.copy()
    for _ in range(5): k=int(Y.argmax()); pk.append(k); Y[max(0,k-12):k+13]=0
    j=max(np.abs(np.diff(h[:240].mean(1))).max(),np.abs(np.diff(h[-24000:].mean(1))).max()); print(f"{i:10} {L(h):6.1f} LUFS / {20*np.log10(m.true_peak(h)):5.1f} dBTP     {(a[-1]-a[0])/48:5.0f} ms / {L(t):6.1f}     {sorted(pk)}   {j:.3f}")
    for c,x in enumerate((t,h)):
        x=x.mean(1); n=1024; hop=max(1,len(x)//(420 if c==0 else 960)); W=np.hanning(n); S=np.array([np.abs(np.fft.rfft(x[q:q+n]*W))[:150] for q in range(0,len(x)-n,hop)]).T; S=20*np.log10(S+1e-6); S=np.clip((S+30)/70,0,1); img=Image.fromarray((np.stack([S*255,S**2*190,S**3*90+20],-1)).astype("uint8")[::-1]).resize((420 if c==0 else 960,100)); im.paste(img,(100+c*430,r*110+5))
    d.text((6,r*110+45),i,fill=(230,230,235))
im.save(f"{D}/sheet.png")
