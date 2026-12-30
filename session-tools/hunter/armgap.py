"""Where the swing arm meets the tyre, by steering angle (top view, hub at 0,0; metres)."""
import numpy as np
half, R = 0.206, 0.583
for deg in (20, 24, 27.5, 30):
    t = np.radians(deg); print(f"{deg} deg: sidewall |x| at distance behind the hub:", "  ".join(f"{d:.2f}->{half*np.cos(t)+d*np.sin(t):.3f}" for d in (0, .1, .2, .3, .4, .5)))
print("arm inner face now:     ", "  ".join(f"{d:.2f}->{0.250+0.330*max(0,d-0.02):.3f}" for d in (0, .1, .2, .3, .4, .5)))
