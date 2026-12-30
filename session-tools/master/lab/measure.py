"""Loudness and health of a mix: python3.13 measure.py <folder|file> [--json out]     48 kHz stereo WAV in, one line per file out.
BS.1770-4 K-weighting and gates, EBU 3342 range, 4x oversampled true peak."""
import sys, json, glob, os, wave, struct
import numpy as np
SR=48000
def read(p):
    b=open(p,"rb").read(); fmt=struct.unpack("<HH",b[20:24]); i=b.index(b"data")+8
    return np.frombuffer(b[i:],"<f4").reshape(-1,2).astype(float) if fmt[0]==3 else np.frombuffer(b[i:],"<i2").reshape(-1,2)/32768.
def biquad(x,b,a):
    try:
        from scipy.signal import lfilter
        return lfilter(b,a,x,axis=0)
    except ImportError:
        n=1<<int(np.ceil(np.log2(len(x)+SR))); w=np.exp(-2j*np.pi*np.arange(n//2+1)/n); H=(b[0]+b[1]*w+b[2]*w*w)/(a[0]+a[1]*w+a[2]*w*w)   # linear convolution: the tail dies well inside the pad
        return np.fft.irfft(np.fft.rfft(x,n,axis=0)*H[:,None],n,axis=0)[:len(x)]
def kw(x):
    x=biquad(x,[1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585])
    return biquad(x,[1,-2,1],[1,-1.99004745483398,.99007225036621])
L=lambda e: -.691+10*np.log10(np.maximum(e,1e-12))
def blocks(k,sec,hop):
    n,h=int(sec*SR),int(hop*SR); c=np.vstack([[0,0],np.cumsum(k*k,axis=0)]); s=np.arange(0,len(k)-n+1,h); return ((c[s+n]-c[s])/n).sum(1) if len(s) else np.array([(k*k).mean(0).sum()])
def true_peak(x):
    n=len(x); X=np.fft.rfft(x,axis=0); m=n*4; Y=np.zeros((m//2+1,2),complex); Y[:len(X)]=X; return np.abs(np.fft.irfft(Y,m,axis=0)*4).max()
def band(x,lo,hi):
    n=len(x); f=np.fft.rfftfreq(n,1/SR); X=np.abs(np.fft.rfft(x.mean(1)))**2; return X[(f>=lo)&(f<hi)].sum()/max(X[f>5].sum(),1e-20)
def measure(x):
    k=kw(x); m=blocks(k,.4,.1); g=m[L(m)>-70]; i=-70.
    if len(g): r=g[L(g)>L(g.mean())-10]; i=float(L(r.mean())) if len(r) else -70.
    s=blocks(k,3,.1); sl=L(s); q=s[sl>-70]; lra=0.
    if len(q)>5: z=L(q[L(q)>L(q.mean())-20]); lra=float(np.percentile(z,95)-np.percentile(z,10))
    mono=np.repeat(x.mean(1)[:,None],2,1); l,r=x[:,0],x[:,1]; rms=lambda v: np.sqrt((v*v).mean()+1e-20)
    phone=np.fft.rfft(x,axis=0); f=np.fft.rfftfreq(len(x),1/SR); phone[(f<180)|(f>12000)]=0; ph=np.fft.irfft(phone,len(x),axis=0); mk=blocks(kw(ph),.4,.1); mk=mk[L(mk)>-70]
    return dict(lufs=round(i,1),short_max=round(float(sl.max()),1),mom_max=round(float(L(m).max()),1),tp=round(float(20*np.log10(max(true_peak(x),1e-9))),1),lra=round(lra,1),balance=round(float(20*np.log10(rms(l)/rms(r))),1),corr=round(float((l*r).mean()/(rms(l)*rms(r))),2),mono_loss=round(float(L(blocks(kw(mono),.4,.1)).mean()-L(m).mean()),1),sub40=round(100*band(x,5,40),1),harsh=round(10*np.log10(max(band(x,2500,5000),1e-9)),1),phone=round(float(L(mk.mean())) if len(mk) else -70.,1),clipped=int((np.abs(x)>=.999).sum()))
if __name__=="__main__":
    a=sys.argv[1]; fs=sorted(glob.glob(a+"/*.wav")) if os.path.isdir(a) else [a]; out={}
    print(f"{'scene':10}"+"".join(f"{h:>10}" for h in ("LUFS","short max","mom max","dBTP","range","L-R dB","corr","mono","<40Hz %","2.5-5k dB","phone","clipped")))
    for f in fs: r=measure(read(f)); n=os.path.basename(f)[:-4]; out[n]=r; print(f"{n:10}"+"".join(f"{v:>10}" for v in r.values()))
    if "--json" in sys.argv: json.dump(out,open(sys.argv[sys.argv.index("--json")+1],"w"),indent=1)
