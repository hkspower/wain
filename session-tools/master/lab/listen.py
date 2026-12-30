"""The before/after listening file: python3.13 listen.py <master dir>. Same moment twice, old then new, at their real loudness: nothing is evened out."""
import sys,json; M=sys.argv[1]; sys.path.insert(0,M+"/lab"); import numpy as np, measure as m, subprocess
SR=48000; W=lambda d,n,a,s: m.read(f"{M}/wav/{d}/{n}.wav")[int(a*SR):int((a+s)*SR)].copy()
def fade(x,i=.03,o=.12):
    n,k=int(i*SR),int(o*SR); x[:n]*=np.linspace(0,1,n)[:,None]; x[-k:]*=np.linspace(1,0,k)[:,None]; return x
def beep(n):      # one short pip before the old one, two before the new one
    t=np.arange(int(.07*SR))/SR; p=.06*np.sin(2*np.pi*1200*t)*np.hanning(len(t)); g=np.zeros(int(.09*SR)); s=np.concatenate([np.concatenate([p,g]) for _ in range(n)]+[np.zeros(int(.12*SR))]); return np.stack([s,s],1)
SEG=[("Main menu music","menu",2,4),("Cruising at 100 km/h","cruise",5,3.5),("Full throttle into the tunnel","gears",9.6,5.2),("Rival talking","voice",2.2,5),("Rain","rain",4,3.5),("Flat-out battle with nitrous and a crash","battle",7,5),("Race start: film, voice, three horns","start",2.6,4.6)]
out=[]; t=0; idx=[]
for name,n,a,s in SEG:
    for d,k in (("before",1),("final",2)):
        b=beep(k); idx.append((round(t+len(b)/SR,1),name,"old" if d=="before" else "new")); x=fade(W(d,n,a,s)); out+=[b,x]; t+=(len(b)+len(x))/SR
x=fade(m.read(f"{M}/wav/menus/menus.wav")); idx.append((round(t,1),"The new menu sounds (move, open, refuse, confirm, back)","new")); out.append(x); t+=len(x)/SR
y=np.concatenate(out); print(f"{len(y)/SR:.1f} s, true peak {20*np.log10(m.true_peak(y)):.1f} dBTP"); [print(f"{int(a//60)}:{a%60:04.1f}  {b}  {n}") for a,n,b in idx]
i=(np.clip(y,-1,1)*32767).astype("<i2"); import wave; w=wave.open(f"{M}/before-after.wav","wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(i.tobytes()); w.close()
subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{M}/before-after.wav","-codec:a","libmp3lame","-b:a","256k",f"{M}/before-after.mp3"],check=True); json.dump(idx,open(f"{M}/listen.json","w"))
