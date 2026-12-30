import json, struct, numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4,"MAT4":16}
def load(path):
    b=open(path,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); o=20+n+8
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; dt=np.dtype(CT[a['componentType']]); c=NC[a['type']]; off=o+v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride') or dt.itemsize*c
        raw=np.frombuffer(b,np.uint8,count=st*(a['count']-1)+dt.itemsize*c,offset=off); idx=np.arange(a['count'])[:,None]*st+np.arange(dt.itemsize*c)
        r=raw[idx].copy().view(dt).reshape(a['count'],c)
        if a.get('normalized'): r=np.maximum(r/np.iinfo(dt).max,-1)
        return r
    out=[]
    def mat(nd):
        if 'matrix' in nd: return np.array(nd['matrix'],float).reshape(4,4).T
        T=np.eye(4); x,y,z,w=nd.get('rotation',[0,0,0,1]); R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
        T[:3,:3]=R*np.array(nd.get('scale',[1,1,1])); T[:3,3]=nd.get('translation',[0,0,0]); return T
    def walk(i,M,root):
        nd=j['nodes'][i]; M=M@mat(nd)
        if 'mesh' in nd:
            for p in j['meshes'][nd['mesh']]['primitives']:
                P=acc(p['attributes']['POSITION']).astype(float); P=P@M[:3,:3].T+M[:3,3]; I=acc(p['indices']).ravel().astype(int) if 'indices' in p else np.arange(len(P))
                m=j['materials'][p['material']].get('name','?') if 'material' in p else '?'
                out.append((nd.get('name',''),m,P[I].reshape(-1,3,3)))
        for c in nd.get('children',[]): walk(c,M,root)
    for r in j['scenes'][j.get('scene',0)]['nodes']: walk(r,np.eye(4),r)
    return out
