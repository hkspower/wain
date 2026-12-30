"""rep.py: apply exact one-off replacements listed in a Python file (pairs of old, new) to the repo script."""
import sys
T = "/home/user/wain/tools/blender/render_towers.py"
s = open(T).read()
ns = {}
exec(open(sys.argv[1]).read(), ns)
for old, new in ns["PAIRS"]:
    assert s.count(old) == 1, (s.count(old), old[:90])
    s = s.replace(old, new)
open(T, "w").write(s)
import ast
ast.parse(s)
print("ok", len(s.splitlines()), "lines")
