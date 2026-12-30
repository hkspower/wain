import json,struct
import numpy as np
S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/sharq/"
f=open(S+"glb/scene.glb","rb"); f.read(12); n,_=struct.unpack("<II",f.read(8)); j=json.loads(f.read(n)); f.read(8); B=f.read()
R=np.array(json.load(open(S+"scene.json"))["centreline"]["rows"])
for nm in("palm-crowns-kept","palm-crowns-full","palm-crowns-young"):
    x=[q for q in j["nodes"] if q.get("name")==nm][0]; p=j["meshes"][x["mesh"]]["primitives"][0]; a=j["accessors"][p["attributes"]["POSITION"]]; v=j["bufferViews"][a["bufferView"]]; o=v.get("byteOffset",0)+a.get("byteOffset",0); st=v.get("byteStride",12)//4; P=np.frombuffer(B,np.float32,count=st*(a["count"]-1)+3,offset=o); P=np.stack([P[i::st][:a["count"]] for i in range(3)],1); left=P; cs=[]
    while len(left)>50:
        c=left[0]
        for _ in range(4): m=np.hypot(left[:,0]-c[0],left[:,2]-c[2])<4.0; c=left[m].mean(0)
        cs.append((c[0],-c[2],left[m][:,1].max())); m=np.hypot(left[:,0]-c[0],left[:,2]-c[2])<4.6; left=left[~m]
    out=[]
    for X,Y,h in cs:
        i=((X-R[:,1])**2+(Y-R[:,2])**2).argmin(); dx,dy=X-R[i,1],Y-R[i,2]; out.append((round(R[i,0]+dx*R[i,3]+dy*R[i,4]),round(dx*R[i,4]-dy*R[i,3],1),round(float(h),1)))
    print(nm,len(out),sorted(out,key=lambda t:abs(t[0]))[:10])
