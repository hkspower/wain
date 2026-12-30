import sys, json, struct
import numpy as np
def load(path):
    with open(path,'rb') as f:
        magic, ver, length = struct.unpack('<4sII', f.read(12))
        clen, ctype = struct.unpack('<I4s', f.read(8))
        js = json.loads(f.read(clen))
    return js
def mat4(n):
    if 'matrix' in n:
        return np.array(n['matrix'],dtype=float).reshape(4,4).T
    T=np.eye(4)
    if 'translation' in n: T[:3,3]=n['translation']
    R=np.eye(4)
    if 'rotation' in n:
        x,y,z,w=n['rotation']
        R[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
    S=np.eye(4)
    if 'scale' in n: S[0,0],S[1,1],S[2,2]=n['scale']
    return T@R@S
def bbox(js):
    nodes=js['nodes']; mn=np.full(3,1e9); mx=np.full(3,-1e9); nm=0
    def walk(i,M):
        nonlocal mn,mx,nm
        n=nodes[i]; M2=M@mat4(n)
        if 'mesh' in n:
            nm+=1
            for p in js['meshes'][n['mesh']]['primitives']:
                a=js['accessors'][p['attributes']['POSITION']]
                lo,hi=np.array(a['min']),np.array(a['max'])
                for cx in (lo[0],hi[0]):
                    for cy in (lo[1],hi[1]):
                        for cz in (lo[2],hi[2]):
                            q=(M2@np.array([cx,cy,cz,1.0]))[:3]
                            mn=np.minimum(mn,q); mx=np.maximum(mx,q)
        for c in n.get('children',[]): walk(c,M2)
    for s in js['scenes'][js.get('scene',0)]['nodes']: walk(s,np.eye(4))
    return mn,mx,nm
for p in sys.argv[1:]:
    js=load(p); mn,mx,nm=bbox(js)
    mats=sorted(set(m.get('name','?') for m in js.get('materials',[])))
    print(p.split('/')[-1], 'mesh nodes',nm,'meshes',len(js.get('meshes',[])),'size xyz',np.round(mx-mn,3))
    print('   materials:', ', '.join(mats)[:900])
