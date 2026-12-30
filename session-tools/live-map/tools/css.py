import re,sys
def rules(p):
    s=open(p,encoding='utf8').read(); out=[];st=[];buf='';
    for ch in s:
        if ch=='{': st.append(buf.strip()); buf=''
        elif ch=='}':
            if buf.strip(): out.append(' >> '.join(st)+' { '+buf.strip()+' }')
            if st: st.pop()
            buf=''
        else: buf+=ch
    return out
a,b=rules(sys.argv[1]),rules(sys.argv[2]); A,B=set(a),set(b)
print(len(a),len(b)); print('LIVE only:'); [print('  ',x[:400]) for x in a if x not in B]; print('REPO only:'); [print('  ',x[:400]) for x in b if x not in A]
