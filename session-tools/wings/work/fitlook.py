import glb,raster,numpy as np,json,sys
from PIL import Image,ImageDraw
CW={'wing-carbon':(92,96,104),'wing-alu':(200,204,210),'wing-dark':(20,22,26),'wing-light':(255,50,40)}
src=sys.argv[1];cars=sys.argv[2].split(',');wings=sys.argv[3].split(',');out=sys.argv[4];mode=sys.argv[5] if len(sys.argv)>5 else 'q'
D=json.load(open(src));w,h=(400,250) if mode!='big' else (900,600);S=Image.new('RGB',(w*len(wings),h*len(cars)))
for i,c in enumerate(cars):
    parts=[p for p in glb.load(f'/home/user/wain/public/models/whole-{c}.glb') if p[0].strip().lower()!='wing'];T=np.concatenate([p[2] for p in parts]);C=[raster.COL.get(p[1].split('.')[0],(150,150,150)) for p in parts for _ in range(len(p[2]))]
    if c=='demon':
        k=~np.all((np.abs(np.abs(T[:,:,0])-.4)<.02)&(T[:,:,1]>.85)&(T[:,:,2]<-1.45),1);C=[q for q,m in zip(C,k) if m];T=T[k]
    tail=T[:,:,2].min();y=1.0 if c not in('mini','ford') else 1.25
    for j,n in enumerate(wings):
        if n not in D[c]: continue
        W=np.concatenate([np.array(p['t']).reshape(-1,3,3) for p in D[c][n]]);K=[CW[p['m']] for p in D[c][n] for _ in range(len(p['t'])//3)]
        e,to,fov,o={'q':((2.3,y+.9,tail-2.6),(0,y-.05,tail+.35),34,None),'side':((6,y+.05,tail+.3),(0,y+.05,tail+.3),0,1.0),'rear':((0,y+.15,tail-6),(0,y+.15,0),0,1.5),'big':((1.7,y+.75,tail-1.5),(.25,y-.02,tail+.3),36,None)}[mode]
        im=raster.view(np.concatenate([T,W]),C+K,e,to,fov,w,h,o);ImageDraw.Draw(im).text((5,5),f'{c} {n}',fill=(0,0,0));S.paste(im,(j*w,i*h))
S.save(out)
