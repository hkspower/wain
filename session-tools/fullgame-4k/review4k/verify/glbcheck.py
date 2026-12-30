import json, struct, sys, collections
p='/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/sharq/glb/scene.glb'
f=open(p,'rb'); magic,ver,length=struct.unpack('<III',f.read(12)); clen,ctype=struct.unpack('<II',f.read(8)); J=json.loads(f.read(clen))
nodes=J['nodes']; meshes=J['meshes']; acc=J['accessors']
parent={}
for i,n in enumerate(nodes):
    for c in n.get('children',[]): parent[c]=i
print('nodes',len(nodes),'meshes',len(meshes),'scenes roots',len(J['scenes'][0]['nodes']))
# transforms present?
tr=collections.Counter()
for i,n in enumerate(nodes):
    k=tuple(sorted(x for x in ('translation','rotation','scale','matrix') if x in n))
    tr[(k, i in parent, 'mesh' in n)]+=1
for k,v in tr.items(): print('  transform keys',k[0],'hasParent',k[1],'hasMesh',k[2],'n',v)
def bounds(n):
    lo=[1e9]*3; hi=[-1e9]*3
    for pr in meshes[n['mesh']]['primitives']:
        a=acc[pr['attributes']['POSITION']]
        for k in range(3): lo[k]=min(lo[k],a['min'][k]); hi[k]=max(hi[k],a['max'][k])
    return lo,hi
rows=[]
for i,n in enumerate(nodes):
    if 'mesh' not in n: continue
    lo,hi=bounds(n)
    t=n.get('translation',[0,0,0]); s=n.get('scale',[1,1,1]); r=n.get('rotation',[0,0,0,1])
    # world up is glTF y (assuming no rotation); note rotation if any
    ylo=lo[1]*s[1]+t[1]; yhi=hi[1]*s[1]+t[1]
    rows.append((n.get('name','?'),ylo,yhi,(hi[0]-lo[0])*s[0],(hi[2]-lo[2])*s[2],r!=[0,0,0,1],i in parent, t, s))
PRE=('road-line','road-dash','road-approach','road-stop','road-arrow','road-zebra','road-legend','road-stud','street-dash','street-stop')
print('--- marking nodes (name, ymin, ymax, xsize, zsize, rotated, hasParent)')
seen=collections.defaultdict(list)
for r in rows:
    for p_ in PRE:
        if r[0]==p_ or r[0].startswith(p_+'-') or r[0].startswith(p_+'.') or r[0].startswith(p_):
            seen[p_].append(r); break
for p_ in PRE:
    rs=seen[p_]
    exact=[r for r in rs if r[0]==p_ or r[0].startswith(p_+'-') or r[0].startswith(p_+'.')]
    print(p_,'n',len(rs),'matched-by-users()',len(exact),'names',sorted(set(r[0] for r in rs))[:6],'ymin %.4f..%.4f ymax %.4f..%.4f'%(min(r[1] for r in rs),max(r[1] for r in rs),min(r[2] for r in rs),max(r[2] for r in rs)) if rs else '', 'rot',any(r[5] for r in rs),'parent',any(r[6] for r in rs))
print('--- all mesh nodes with ymin < 0.12 and footprint > 4 m2 (candidate ground layers), sorted by ymax')
g=[r for r in rows if r[1]<0.12 and r[3]*r[4]>4 and r[2]<0.4]
agg=collections.defaultdict(list)
for r in g: agg[r[0].split('.')[0].rstrip('0123456789-')].append(r)
for k,rs in sorted(agg.items(), key=lambda kv:max(r[2] for r in kv[1])):
    print('  %-28s n %3d  ymin %.4f..%.4f  ymax %.4f..%.4f  biggest %.0fx%.0f m'%(k,len(rs),min(r[1] for r in rs),max(r[1] for r in rs),min(r[2] for r in rs),max(r[2] for r in rs),max(r[3] for r in rs),max(r[4] for r in rs)))
print('--- other names containing paint/mark/line/dash/arrow/zebra/legend/stop not in PRE')
for r in rows:
    nm=r[0]
    if any(s in nm for s in ('paint','mark','line','dash','arrow','zebra','legend','stop','stud','decal','patch','skid','puddle','crack','manhole','drain')) and not any(nm==p_ or nm.startswith(p_+'-') or nm.startswith(p_+'.') for p_ in PRE):
        print('  ',nm,'y %.4f..%.4f'%(r[1],r[2]),'size %.1fx%.1f'%(r[3],r[4]))
