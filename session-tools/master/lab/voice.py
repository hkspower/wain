import sys; M=sys.argv[1]; sys.path.insert(0,M+"/lab"); import measure as m, numpy as np
for d in ("before","final"):
    a=m.read(f"{M}/wav/{d}/voice.wav"); v=m.read(f"{M}/wav/v-{d}/voice.wav"); n=min(len(a),len(v)); g=(a[:n]*v[:n]).sum()/(v[:n]**2).sum(); r=a[:n]-g*v[:n]; E=lambda z: m.L(m.blocks(m.kw(z),.4,.1)); ev,er=E(v[:n]),E(r); on=ev>ev.max()-12; print(f"{d:7} words {ev[on].mean():6.1f} LUFS, everything else under them {er[on].mean():6.1f}, words stand {(ev-er)[on].mean():4.1f} dB clear (weakest tenth {np.percentile((ev-er)[on],10):4.1f}); driving just before {er[8:22].mean():5.1f}")
