import re,sys,html
for f in ["game_ar"]:
    t=open(f+".html",encoding="utf-8").read()
    t2=re.sub(r"<script.*?</script>","",t,flags=re.S)
    print("=====",f)
    for m in re.finditer(r"<img[^>]*>",t2):
        a=m.group(0)
        g=lambda k:(re.search(k+r'="([^"]*)"',a) or [None,""])[1]
        print(" IMG",g("src")," | alt:",html.unescape(g("alt"))," |",g("width"),"x",g("height"),"|",g("sizes"),"|",g("fetchPriority") or g("fetchpriority"),g("loading"))
    for m in re.finditer(r"<figcaption[^>]*>(.*?)</figcaption>",t2,flags=re.S):
        print(" CAP",html.unescape(re.sub("<[^>]+>","",m.group(1))))
    txt=re.sub(r"<[^>]+>","\n",t2); txt=html.unescape(txt)
    L=[x.strip() for x in txt.split("\n") if x.strip()]
    for x in L:
        if re.search(r"frames|mock|لقطات|صور|From the road|من الشارع|Demon|الشيطان|eight cars|ثماني|cars\b",x): print(" TXT",x[:240])
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>',t,flags=re.S):
        s=m.group(1)
        print(" LD",len(s),re.findall(r'"(?:image|screenshot|thumbnailUrl|logo)":("[^"]*"|\[[^\]]*\]|\{[^}]*\})',s))
