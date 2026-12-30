import sys; M=sys.argv[1]; sys.path.insert(0,M+"/lab"); import measure as m, numpy as np
for d,n in (("sl-old","old"),("sl-new","new")):
    x=m.read(f"{M}/wav/{d}/slider.wav"); P=lambda a,b: 20*np.log10(max(1e-9,abs(x[int(a*48000):int(b*48000)]).max()))
    print(f"{n}: horn before {P(.5,1.2):.1f} dBFS | slider at 0, horn and scrape {P(3,5.8):.1f} dBFS | slider back, horn {P(8,8.7):.1f} dBFS")
