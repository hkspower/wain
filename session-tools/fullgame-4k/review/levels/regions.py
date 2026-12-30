import sys; sys.path.insert(0,'.')
from lv import *
# Regions as fractions (x0, x1, y0, y1), read off the gridded copies.
SKY = {
 ("sharq","front"): (0.32,0.50,0.03,0.22), ("sharq","rear"): (0.45,0.66,0.02,0.14), ("sharq","side"): (0.925,0.995,0.02,0.20),
 ("sharq","wide"): (0.05,0.50,0.02,0.22), ("sharq","wide-back"): (0.56,0.95,0.03,0.22), ("sharq","hero"): (0.75,0.99,0.01,0.10),
 ("salmiya","front"): (0.40,0.68,0.02,0.20), ("salmiya","rear"): (0.42,0.70,0.02,0.14), ("salmiya","side"): (0.46,0.63,0.02,0.25),
 ("salmiya","wide"): (0.36,0.68,0.02,0.22), ("salmiya","wide-back"): (0.42,0.82,0.02,0.25), ("salmiya","hero"): (0.02,0.22,0.02,0.28),
}
HORIZON = {
 ("sharq","front"): (0.78,0.98,0.455,0.495), ("sharq","rear"): (0.25,0.38,0.37,0.43), ("sharq","wide"): (0.02,0.25,0.44,0.47),
 ("sharq","wide-back"): (0.72,0.84,0.50,0.54), ("sharq","hero"): (0.735,0.775,0.33,0.42),
 ("salmiya","front"): (0.77,0.84,0.46,0.50), ("salmiya","rear"): (0.25,0.36,0.38,0.43), ("salmiya","wide"): (0.16,0.25,0.44,0.47),
 ("salmiya","wide-back"): (0.72,0.98,0.51,0.54), ("salmiya","side"): (0.455,0.50,0.36,0.40), ("salmiya","hero"): (0.03,0.07,0.335,0.375),
}
ROAD = {  # the foreground road: the bottom of the frame, on the tarmac
 "front": (0.02,0.98,0.68,1.0), "rear": (0.02,0.98,0.72,1.0), "side": (0.02,0.98,0.70,1.0), "hero": (0.02,0.98,0.70,1.0),
 "wide": (0.30,0.95,0.78,1.0), "wide-back": (0.30,0.90,0.80,1.0),
}
if __name__ == "__main__":
    for spot in SPOTS:
        for view in VIEWS:
            im = load(spot, view)
            print(f"== {spot} {view}")
            if (spot,view) in SKY: show(stats(im, *SKY[(spot,view)], label="sky (clear patch)"))
            if (spot,view) in HORIZON: show(stats(im, *HORIZON[(spot,view)], label="horizon glow band"))
            show(stats(im, *ROAD[view], label="foreground road"))
            # the road without its paint (near-neutral and bright) : tarmac and puddles only
            r = box(im, *ROAD[view]); l = luma(r)
            keep = l < 120
            t = r[keep]; lt = l[keep]
            print("      road without paint/highlights (luma<120): rgb (%.1f, %.1f, %.1f)  p10 %.1f p50 %.1f p90 %.1f ;  share of road under 10: %.1f%%, 10-25: %.1f%%, 25-45: %.1f%%, 45-70: %.1f%%, 70-120: %.1f%%" % (
                *t.mean(axis=0), np.percentile(lt,10), np.percentile(lt,50), np.percentile(lt,90),
                100*(lt<=10).mean(), 100*((lt>10)&(lt<=25)).mean(), 100*((lt>25)&(lt<=45)).mean(), 100*((lt>45)&(lt<=70)).mean(), 100*(lt>70).mean()))
