import re,sys
def lits(p):
    s=open(p,encoding='utf8').read()
    s=re.sub(r'\b[a-zA-Z_$]\w?\w?\(\d{3,4}\)','X()',s); s=re.sub(r'(?<=[{,])\d{3,4}(?=:\()','M',s); s=re.sub(r'\.e\(\d+\)','.e()',s); s=re.sub(r'bind\(\w+,\d+\)','bind()',s); s=re.sub(r'^.*?push\(\[\[\d+\]','',s)
    return re.findall(r'"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|(?<![\w$])\d*\.?\d+(?:e-?\d+)?|\.[A-Za-z_$][\w$]{2,}|[A-Za-z_$][\w$]{3,}(?=:)',s)
from collections import Counter
a,b=lits(sys.argv[1]),lits(sys.argv[2]); ca,cb=Counter(a),Counter(b)
print(len(a),len(b),'same order' if a==b else 'same set' if ca==cb else 'DIFF', [(k[:50],v) for k,v in (ca-cb).items()][:25], [(k[:50],v) for k,v in (cb-ca).items()][:25])
