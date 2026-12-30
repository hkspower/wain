import sys,glob,os; M=sys.argv[1]; sys.path.insert(0,M+"/lab"); import measure as m
D=sys.argv[2] if len(sys.argv)>2 else "layers"; T={}
for f in glob.glob(f"{M}/wav/{D}/*.wav"):
    s,l=os.path.basename(f)[:-4].rsplit("-",1); r=m.measure(m.read(f)); T.setdefault(l,{})[s]=(r["lufs"],r["harsh"])
S=sorted({s for v in T.values() for s in v}); print("layer".ljust(16)+"".join(s.rjust(16) for s in S)+"     (LUFS / 2.5-5 kHz share dB)")
for l,v in sorted(T.items(),key=lambda k:-max(x[0] for x in k[1].values())): print(l.ljust(16)+"".join((f"{v[s][0]:6.1f} /{v[s][1]:6.1f}" if s in v and v[s][0]>-60 else "-").rjust(16) for s in S))
