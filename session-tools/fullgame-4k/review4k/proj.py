import json, math
import numpy as np
D = json.load(open('/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/sharq/scene.json'))
ROWS = D['centreline']['rows']; ROAD_Z = D['frame']['roadZ']
def road_at(ds):
    lo = ROWS[0][0]; step = ROWS[1][0]-lo
    f = min(max((ds-lo)/step, 0.0), len(ROWS)-1.0); i = min(int(f), len(ROWS)-2); t = f-i
    a, b = ROWS[i], ROWS[i+1]
    p = np.array([a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t, ROAD_Z])
    h = np.array([a[3]+(b[3]-a[3])*t, a[4]+(b[4]-a[4])*t, 0.0]); h /= np.linalg.norm(h)
    return p, h, np.array([h[1], -h[0], 0.0]), a[5]+(b[5]-a[5])*t
def on_road(ds, lat, z):
    p, h, r, _ = road_at(ds); return p + r*lat + np.array([0, 0, z])
AT = 6.0; L = (4.92+4.71)/2
MID = AT + 0.45 - L/2
W, H = 3840, 2160; F = 33.0/36.0*W
cam = on_road(MID-10.0, 3.4, 1.35); tgt = on_road(MID+4.0, -0.75, 0.75)
fw = tgt-cam; fw /= np.linalg.norm(fw)
right = np.cross(fw, [0, 0, 1.0]); right /= np.linalg.norm(right)
up = np.cross(right, fw)
def project(p):
    v = np.asarray(p, float)-cam
    z = v.dot(fw)
    if z <= 0.05: return None
    return (W/2 + F*v.dot(right)/z, H/2 - F*v.dot(up)/z, z)
def unproject_ground(x, y, zplane=ROAD_Z):
    d = fw*F + right*(x-W/2) - up*(y-H/2)
    if d[2] >= 0: return None
    t = (zplane-cam[2])/d[2]
    return cam + d*t
def ray(x, y):
    d = fw*F + right*(x-W/2) - up*(y-H/2); return d/np.linalg.norm(d)
if __name__ == '__main__':
    print('MID', MID, 'cam', cam.round(2), 'tgt', tgt.round(2), 'fw', fw.round(3))
    # check: black car footprint
    for cid, nose, ln, lat in (('black', 6.0, 4.92, -1.75), ('zeta', 6.9, 4.71, 1.75)):
        mid = nose-ln/2
        pts = [project(on_road(mid+a, lat+b, 0.0)) for a in (-2.6, 2.6) for b in (-1.1, 1.1)]
        xs = [p[0]/W for p in pts]; ys = [p[1]/H for p in pts]
        print(cid, 'footprint x %.4f-%.4f y %.4f-%.4f' % (min(xs), max(xs), min(ys), max(ys)))
    print('horizon y', H/2 - F*(-fw[2])/math.hypot(fw[0], fw[1]) if False else H/2 + F*fw[2]/math.hypot(fw[0], fw[1]))
