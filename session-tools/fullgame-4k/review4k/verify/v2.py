import numpy as np
from PIL import Image
F='/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/'
A=Image.open(F+'4k-first/game-rear.png').convert('RGB'); P=Image.open(F+'prev12/game-rear.png').convert('RGB'); W=Image.open(F+'prev12/game-wide.png').convert('RGB')
a=np.asarray(A).astype(np.int32); p=np.asarray(P).astype(np.int32); w=np.asarray(W).astype(np.int32)
L=lambda x:(0.2126*x[...,0]+0.7152*x[...,1]+0.0722*x[...,2])
la,lp,lw=L(a),L(p),L(w)
def st(name,reg):
    r=reg.reshape(-1,3); l=L(r)
    print('%-34s n %6d mean rgb (%.0f,%.0f,%.0f) luma p50 %.0f p90 %.0f max %.0f | >=250 any-ch %d, all-ch>=235 %d, luma>=250 %d'%(name,len(r),*r.mean(0),np.median(l),np.percentile(l,90),l.max(),(r.max(1)>=250).sum(),(r.min(1)>=235).sum(),(l>=250).sum()))
print('== wide preview: white blob bottom-left')
st('wide prev x120-360,y460-540',w[460:540,120:360])
ys,xs=np.where(lw>=235); m=(ys>400)&(xs<420)
print('  wide prev px luma>=235 in x<420,y>400: n=%d'%m.sum(), 'bbox x %d-%d y %d-%d'%(xs[m].min(),xs[m].max(),ys[m].min(),ys[m].max()) if m.sum() else '')
print('  as share of the preview frame: %.2f%%; in 4K px that is about %d px'%(100*m.sum()/lw.size, m.sum()*16))
print('  whole wide prev >=250 share %.2f%%, >=235 share %.2f%%'%(100*(lw>=250).mean(),100*(lw>=235).mean()))
print('== rear preview: bottom-edge patch')
ys,xs=np.where(lp>=180); m=(ys>490)&(xs>520)&(xs<640)
print('  rear prev px luma>=180 in x520-640,y>490: n=%d'%m.sum(), 'bbox(4K terms) x %d-%d y %d-%d'%(xs[m].min()*4,xs[m].max()*4+4,ys[m].min()*4,ys[m].max()*4+4) if m.sum() else '', 'max %.0f'%lp[490:,520:640].max())
st('rear 4K same box 2230-2400,1980-2160',a[1980:2160,2230:2400])
print('== wing bar')
st('4K wing 720-1082,931-945',a[931:945,720:1082]); st('4K wing 495-1085,920-948',a[920:948,495:1085]); st('prev wing (124-272,230-237)',p[230:237,124:272])
for y in range(228,240): print('   prev y',y,' '.join('%3.0f'%v for v in lp[y,118:276:6]))
print('== zeta roof corner'); st('4K 2060-2149,1028-1111',a[1028:1111,2060:2149]); st('prev same',p[257:278,515:538])
print('== zeta right flank'); st('4K 2545-2735,1050-1310',a[1050:1310,2545:2735]); st('prev same',p[262:328,636:684])
print('== puddle slab'); st('4K 1005-1140,1712-1812',a[1712:1812,1005:1140]); st('prev same',p[428:453,251:285])
print('== signals')
for nm,(x0,x1,y0,y1) in {'left 2585-2605,675-700':(2585,2605,675,700),'right 3148-3170,662-688':(3148,3170,662,688)}.items():
    r=a[y0:y1,x0:x1].reshape(-1,3); lit=r[r[:,0]>=200]
    print('  ',nm,'lit n',len(lit),'mean rgb',lit.mean(0).round(0) if len(lit) else None,'px with r>=250',(r[:,0]>=250).sum(),'of which g>128',((r[:,0]>=250)&(r[:,1]>128)).sum())
print('== tail lamp reference (black demon lamps box)'); r=a[int(.4273*2160):int(.5833*2160),int(.1104*3840):int(.2558*3840)].reshape(-1,3); lit=r[(r[:,0]>=200)&(r[:,1]<140)]; print('  red-lit n',len(lit),'mean',lit.mean(0).round(0))
print('== road levels'); 
for nm,im in (('4K',la),('prev',lp)):
    h=im.shape[0]; lo=im[int(h*2/3):]; print('  ',nm,'lower third p10 %.1f p50 %.1f p90 %.1f'%tuple(np.percentile(lo,[10,50,90])))
print('== band shares (true black 0-4, anchor 5-10, 250+)')
for nm,im in (('4K',la),('prev',lp),('wide prev',lw)):
    print('  ',nm,'0-4 %.2f%%  5-10 %.2f%%  235-249 %.2f%%  250+ %.2f%%'%(100*(im<4.5).mean(),100*((im>=4.5)&(im<10.5)).mean(),100*((im>=235)&(im<250)).mean(),100*(im>=250).mean()))
# stars: local maxima in open sky
def stars(im,x0,x1,y0,y1,thr):
    reg=im[y0:y1,x0:x1]; bg=np.median(reg)
    from numpy.lib.stride_tricks import sliding_window_view as sw
    pad=np.pad(reg,1,mode='edge'); mx=sw(pad,(3,3)).max((2,3))
    pk=(reg==mx)&(reg>bg+thr)
    return reg[pk],bg
for nm,im,sc in (('4K',la,1),('prev',lp,4)):
    v,bg=stars(im,0,1150//sc,0,560//sc,25)
    print('== stars',nm,'n',len(v),'bg %.0f'%bg,'peak p10 %.0f p50 %.0f p90 %.0f max %.0f'%tuple(np.percentile(v,[10,50,90,100])),'n>=200',(v>=200).sum(),'n>=235',(v>=235).sum())
# crops for viewing
def crop(img,box,scale,name,res=Image.LANCZOS):
    c=img.crop(box); c=c.resize((c.width*scale,c.height*scale),res); c.save(F+'review4k/verify/'+name); 
crop(A,(430,860,1130,1010),2,'wing4k.png'); crop(P,(107,215,283,253),8,'wingprev.png',Image.NEAREST)
crop(W,(60,420,420,540),4,'wideblob.png',Image.NEAREST); crop(P,(520,480,660,540),8,'rearedge.png',Image.NEAREST)
crop(A,(2380,630,2660,730),4,'sigL.png',Image.NEAREST); crop(A,(3090,640,3200,730),4,'sigR.png',Image.NEAREST)
crop(A,(950,1680,1290,1840),3,'slab.png'); crop(A,(1980,980,2220,1160),3,'roof.png')
crop(A,(300,150,940,510),2,'stars4k.png',Image.NEAREST); crop(P,(75,37,235,127),8,'starsprev.png',Image.NEAREST)
