import re,sys
def norm(p):
    h=open(p,encoding='utf8').read()
    h=re.sub(r'-[0-9a-f]{16}\.(js|css)',r'-H.\1',h); h=re.sub(r'/css/[0-9a-f]{16}\.css','/css/H.css',h); h=re.sub(r'/chunks/(\w+)-H',r'/chunks/X-H',h)
    return h
a=norm(sys.argv[1]); b=norm(sys.argv[2])
def body(h):
    s=h[h.index('<body'):]; k=s.find('<script'); return s
A=body(a);B=body(b)
sa=A[:A.index('self.__next_f')] if 'self.__next_f' in A else A
sb=B[:B.index('self.__next_f')] if 'self.__next_f' in B else B
print(len(sa),len(sb),sa==sb)
import difflib
if sa!=sb:
    ta=re.split(r'(?=<)',sa);tb=re.split(r'(?=<)',sb)
    for l in list(difflib.unified_diff(ta,tb,lineterm='',n=0))[:60]: print(l[:300])
