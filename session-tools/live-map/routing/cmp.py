import re,glob,sys,os
R=sys.argv[1]; 
def rd(p): return open(p,encoding='utf8',errors='replace').read()
live=''.join(rd(p) for p in glob.glob(R+'/js/*.js') if 'chunks__7815' not in p and '5263-78e' not in p)
def norm(s): return re.sub(r'\\u([0-9a-fA-F]{4})',lambda m:chr(int(m.group(1),16)),s).replace('\\n','\n').replace("\\'","'").replace('\\"','"')
liveN=norm(live)
files={}
for root in ['src/game','src/app/(en)/race','src/lib','src/components']:
    for d,_,fs in os.walk(os.path.join(sys.argv[2],root)):
        for f in fs:
            if f.endswith(('.ts','.tsx')): files[os.path.join(d,f)]=rd(os.path.join(d,f))
srcN=norm('\n'.join(files.values()))
def strip(s):
    s=re.sub(r'/\*.*?\*/','',s,flags=re.S); return re.sub(r'(?m)(^|\s)//.*$','',s)
tot=0;miss=[]
for p,t in files.items():
    for m in re.findall(r'"((?:[^"\\\n]|\\.){10,})"',strip(t)):
        if m.startswith(('@/','./','next/')) : continue
        tot+=1
        if norm(m) not in liveN: miss.append((os.path.basename(p),m[:150]))
print('source strings',tot,'not in live',len(miss))
from collections import Counter
print(Counter(a for a,_ in miss).most_common(40))
for a in miss[:int(sys.argv[3])]: print('  S-',a)
# live -> source
l=''.join(rd(R+'/js/'+f) for f in os.listdir(R+'/js') if f.startswith(('1540','2780','5263-cf','6810','race-page')))
seen=set();mm=[]
for m in re.findall(r'"((?:[^"\\\n]|\\.){12,})"',l):
    n=norm(m)
    if n in seen: continue
    seen.add(n)
    if n not in srcN: mm.append(n[:170])
print('live strings',len(seen),'not in source',len(mm))
for a in mm[:int(sys.argv[3])]: print('  L-',a)
