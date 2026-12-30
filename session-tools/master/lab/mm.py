import sys; sys.path.insert(0,sys.argv[1]+"/lab"); import measure as m, numpy as np
for k in ("move","open","back","confirm","refuse"):
    x=m.read(sys.argv[1]+"/wav/menus/%s.wav"%k).mean(1); i=np.where(abs(x)>.02*abs(x).max())[0]; X=np.abs(np.fft.rfft(x))**2; f=np.fft.rfftfreq(len(x),1/48000); w=x[i[0]:i[-1]]; k2=m.kw(np.stack([x,x],1)); e=(k2*k2)[i[0]:i[0]+int(.06*48000)].mean(0).sum(); print(f"{k:8} heard {(i[-1]-i[0])/48:4.0f} ms  peak {20*np.log10(abs(x).max()):6.1f} dBFS  first 60 ms {m.L(e):6.1f} LUFS  phone keeps {100*X[(f>180)].sum()/X.sum():3.0f}%")
