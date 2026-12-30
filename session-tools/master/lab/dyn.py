import sys; M=sys.argv[1]; sys.path.insert(0,M+"/lab"); import measure as m, numpy as np
for d,n in (("t-b","old"),("t-a","new")):
    x=m.read(f"{M}/wav/{d}/t.wav"); R=lambda a,b: np.sqrt((x[int(a*48000):int(b*48000)]**2).mean()); L=lambda a,b: m.L(m.blocks(m.kw(x[int(a*48000):int(b*48000)]),.4,.1)).mean(); print(f"{n}  parked {L(2.5,3.9):6.1f} LUFS | flat out {L(5,7.3):6.1f} | crash {L(7.6,9.2):6.1f} | parked to crash {R(7.6,9.2)/R(2.5,3.9):.1f}x in rms, {L(7.6,9.2)-L(2.5,3.9):.1f} LU as heard")
