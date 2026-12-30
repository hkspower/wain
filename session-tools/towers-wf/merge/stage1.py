"""Stage 1: tower materials, camera and bloom spliced into the repo script, on one set of node helpers."""
import re
W = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-wf/"
T = "/home/user/wain/tools/blender/render_towers.py"
src = open(T).read()
A = open(W + "mat/final_A.py").read()
C = open(W + "mat/final_C.py").read()
D = open(W + "mat/final_D.py").read()

# Block A: drop its private helpers (the shared ones replace them) and rename the calls.
a0 = A.index("def _math(nt, op, a, b=None, c=None):")
a1 = A.index("# Eight shades")
A = A[:a0] + A[a1:]
A = A.replace("_math(", "calc(").replace("_vmath(", "vec(").replace("_smooth(", "smooth(")
A = re.sub(r'_mix\(nt, "MIX", ', "blend(nt, ", A)
assert "_mix(" in A
print([l for l in A.splitlines() if "_mix(" in l])
open(W + "merge/A.py", "w").write(A)
open(W + "merge/C.py", "w").write(C)
open(W + "merge/D.py", "w").write(D)
