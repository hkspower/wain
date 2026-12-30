# Edits waiting for the browser tests to finish (never change src while one runs): python3 pending.py <src folder>
import sys; R=sys.argv[1].rstrip("/")+"/"
p=R+"game/text.ts"; s=open(p).read()
a="""  const run = () => {
    ctx.clearRect(0, 0, width, height);
    paint(ctx);
  };"""; assert s.count(a)==1
s=s.replace(a,"""  const run = () => {
    // Every paint starts from a clean context. The second one, when the fonts land, used to start
    // from what the first left behind, and a painter that scales the context (the district signs, x2)
    // was scaled twice: the sign showed the top left quarter of itself.
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    paint(ctx);
    ctx.restore();
  };"""); open(p,"w").write(s); print("signs fixed in",p)
