import sys,re,json,wave,subprocess; M=sys.argv[1]; H=M+"/horns"; sys.path.insert(0,M+"/lab"); import measure as m, numpy as np
SR=48000; src=open(H+"/src/game/horns.ts").read(); items=re.findall(r'\{ id: "(\w+)", name: "([^"]+)", ar: "([^"]+)", price: (\d+), desc: "([^"]+)" \}',src); fac=dict(re.findall(r'"([\w-]+)": "(\w+)"',src[src.index("const FACTORY"):src.index("/** What a car leaves")])); assert len(items)==12
def cut(x,pad=.12):
    a=np.where(np.abs(x).max(1)>.004)[0]; return x[max(0,a[0]-480):a[-1]+int(pad*SR)]
sil=lambda s: np.zeros((int(s*SR),2))
def pip(n):
    t=np.arange(int(.055*SR))/SR; p=.09*np.sin(2*np.pi*1760*t)*np.hanning(len(t)); g=np.zeros(int(.075*SR)); s=np.concatenate([np.concatenate([p,g]) for _ in range(n)]); return np.stack([s,s],1)
def save(p,x):
    w=wave.open(p+".wav","wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x,-1,1)*32767).astype("<i2").tobytes()); w.close(); subprocess.run(["ffmpeg","-y","-loglevel","error","-i",p+".wav","-c:a","aac","-b:a","192k",p+".m4a"],check=True)
demo=[sil(.3)]; t=.3; idx=[]
for n,(i,en,ar,pr,de) in enumerate(items,1):
    x=np.concatenate([cut(m.read(f"{H}/wav/{i}-tap.wav")),sil(.22),cut(m.read(f"{H}/wav/{i}-hold.wav"))]); save(f"{H}/files/{n:02d}-{i}",x); q=pip(2); idx.append((round(t+len(q)/SR,1),n,i,en,ar,int(pr),de,[k for k,v in fac.items() if v==i])); demo+=[q,sil(.18),x,sil(.4)]; t+=(len(q)+len(x))/SR+.58
mix=m.read(f"{H}/mix/horns.wav"); q=pip(3); idx.append((round(t+len(q)/SR,1),13,"passby","A pickup going by, horn on","سيارة تعدّي وهي تهرن",0,"In the game's own mix, over a driving car: the note falls as it passes.",[])); a=mix[int(8.3*SR):int(11*SR)]; demo+=[q,sil(.18),a,sil(.3)]; y=np.concatenate(demo); save(f"{H}/horns-demo",y); print(f"{len(y)/SR:.1f} s, peak {20*np.log10(np.abs(y).max()):.1f} dBFS"); json.dump(idx,open(f"{H}/index.json","w"),ensure_ascii=False,indent=1); [print(f"{int(a[0]//60)}:{a[0]%60:04.1f} {a[1]:2d} {a[3]}") for a in idx]
