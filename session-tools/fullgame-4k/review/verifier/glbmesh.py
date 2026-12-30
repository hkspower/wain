import json, struct, sys
import numpy as np
def read_glb(path):
    f=open(path,'rb'); magic,ver,length=struct.unpack('<4sII',f.read(12))
    clen,ctype=struct.unpack('<I4s',f.read(8)); js=json.loads(f.read(clen))
    blen,btype=struct.unpack('<I4s',f.read(8)); start=f.tell()
    return js,f,start
def accessor(js,f,start,idx):
    a=js['accessors'][idx]; bv=js['bufferViews'][a['bufferView']]
    comp={5126:('f',4),5123:('H',2),5125:('I',4),5121:('B',1)}[a['componentType']]
    n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    off=start+bv.get('byteOffset',0)+a.get('byteOffset',0)
    stride=bv.get('byteStride',comp[1]*n)
    f.seek(off)
    if stride==comp[1]*n:
        data=np.frombuffer(f.read(a['count']*n*comp[1]),dtype='<'+comp[0]).reshape(a['count'],n)
    else:
        raw=f.read(a['count']*stride); data=np.array([np.frombuffer(raw[i*stride:i*stride+n*comp[1]],dtype='<'+comp[0]) for i in range(a['count'])])
    return data
def node_world(js):
    nodes=js['nodes']; out={}
    def mat4(n):
        if 'matrix' in n: return np.array(n['matrix'],float).reshape(4,4).T
        T=np.eye(4)
        if 'translation' in n: T[:3,3]=n['translation']
        R=np.eye(4)
        if 'rotation' in n:
            x,y,z,w=n['rotation']
            R[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
        S=np.eye(4)
        if 'scale' in n: S[0,0],S[1,1],S[2,2]=n['scale']
        return T@R@S
    def walk(i,M):
        n=nodes[i]; M2=M@mat4(n); out[i]=M2
        for c in n.get('children',[]): walk(c,M2)
    for s in js['scenes'][js.get('scene',0)]['nodes']: walk(s,np.eye(4))
    return out
def mesh_points(js,f,start,name):
    W=node_world(js); pts=[]
    for i,n in enumerate(js['nodes']):
        if n.get('name')==name and 'mesh' in n:
            for p in js['meshes'][n['mesh']]['primitives']:
                P=accessor(js,f,start,p['attributes']['POSITION']).astype(float)
                P4=np.c_[P,np.ones(len(P))]@W[i].T
                # glTF (x,y,z) -> Blender (x,-z,y)
                pts.append(np.c_[P4[:,0],-P4[:,2],P4[:,1]])
    return np.vstack(pts) if pts else None
