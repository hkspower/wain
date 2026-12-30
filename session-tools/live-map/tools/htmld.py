import re,sys,difflib
def body(p):
    h=open(p,encoding='utf8').read()
    i=h.find('self.__next_f'); h=h[:i]
    h=re.sub(r'>\s*<','>\n<',h)
    h=re.sub(r'-[0-9a-f]{16}\.js','-H.js',h); h=re.sub(r'/css/[0-9a-f]+\.css','/css/H.css',h)
    return h.split('\n')
a,b=body(sys.argv[1]),body(sys.argv[2])
for l in difflib.unified_diff(a,b,'LIVE','REPO',lineterm='',n=int(sys.argv[3]) if len(sys.argv)>3 else 1): print(l[:900])
