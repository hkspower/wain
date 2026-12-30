import numpy as np,ctypes,os
from PIL import Image
L=ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)),'ras.so'))
COL={'paint':(150,60,60),'glass':(40,70,130),'taillamp-lens':(255,40,30),'headlamp-lens':(255,240,190),'carbon':(230,170,40),'Screens':(70,70,78),'tire':(35,35,38),'rim-dark':(110,110,120),'grille-mesh':(60,90,60),'exhaust-tip-titanium':(120,140,220)}
def view(tris,cols,eye,to,fov,w,h,ortho=None,ss=2):
    w*=ss;h*=ss;eye=np.array(eye,float);f=np.array(to,float)-eye;f/=np.linalg.norm(f);r=np.cross(f,(0,1,0)) if abs(f[1])<.99 else np.array([1.,0,0]);r=r/np.linalg.norm(r);u=np.cross(r,f)
    t=np.ascontiguousarray(tris,np.float64);c=np.ascontiguousarray(cols,np.float64);im=np.empty((h,w,3),np.uint8);im[:]=(205,210,216);z=np.full((h,w),-1e9,np.float32);P=lambda a:a.ctypes.data_as(ctypes.POINTER(ctypes.c_double if a.dtype==np.float64 else ctypes.c_float if a.dtype==np.float32 else ctypes.c_ubyte))
    s=h/ortho if ortho else h/2/np.tan(np.radians(fov)/2);v=[np.ascontiguousarray(a,np.float64) for a in (eye,r,u,f)]
    L.ras(P(t),P(c),len(t),*[P(a) for a in v],ctypes.c_double(s),1 if ortho else 0,w,h,P(z),P(im));return Image.fromarray(im).resize((w//ss,h//ss),Image.BOX)
