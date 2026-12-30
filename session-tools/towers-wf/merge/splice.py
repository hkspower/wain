"""Replace #@@X@@ markers in the repo script with the prepared block files."""
import sys
W = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-wf/merge/"
T = "/home/user/wain/tools/blender/render_towers.py"
s = open(T).read()
for name in sys.argv[1:]:
    tag = f"#@@{name}@@\n"
    assert tag in s, name
    s = s.replace(tag, open(W + name + ".py").read().rstrip("\n") + "\n")
open(T, "w").write(s)
