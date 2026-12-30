import re,sys,difflib
def lits(p):
    s=open(p,encoding='utf8').read()
    # strings, numbers, property names after dot; identifiers of 1-3 chars dropped
    return re.findall(r'"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|(?<![\w$])\d*\.?\d+(?:e-?\d+)?|\.[A-Za-z_$][\w$]{2,}|[A-Za-z_$][\w$]{3,}(?=:)',s)
a,b=lits(sys.argv[1]),lits(sys.argv[2])
print(len(a),len(b),a==b)
if a!=b:
    n=0
    sm=difflib.SequenceMatcher(None,a,b,autojunk=False) if len(a)<9000 else None
    from collections import Counter
    ca,cb=Counter(a),Counter(b)
    print('only live',[(k[:60],v) for k,v in (ca-cb).items()][:40]); print('only other',[(k[:60],v) for k,v in (cb-ca).items()][:40])
