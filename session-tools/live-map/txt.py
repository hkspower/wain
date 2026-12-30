import re,sys,html
t=open(sys.argv[1]).read(); b=re.sub(r"<(script|style)[\s\S]*?</\1>","",t); b=re.sub(r"<[^>]+>","\n",b); print("\n".join(x.strip() for x in html.unescape(b).split("\n") if x.strip()))
