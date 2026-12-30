# Build a scratch test copy of render_towers.py with the shore block spliced in (the repo file is not touched).
import sys
src = open("/home/user/wain/tools/blender/render_towers.py").read().split("\n")
block = open("shore_block.py").read().rstrip("\n").split("\n")
head = src[:57]            # through "top = H"
tail = src[73:]            # from "# Sodium fill ..." on
assert src[56].startswith("top = H") and src[57].startswith("# Dark sea") and src[73].startswith("# Sodium fill"), (src[56], src[57], src[73])
out = head + block + tail
txt = "\n".join(out)
old = '    sb.inputs["Base Color"].default_value = (0.03, 0.12, 0.16, 1) if morning else (0.02, 0.16, 0.22, 1)\n'
assert old in txt; txt = txt.replace(old, "")
old = "cam_d.sensor_width = 36\n"
assert old in txt; txt = txt.replace(old, old + "cam_d.clip_end = 2000.0 * H\n")
extra = open("extra.py").read() if len(sys.argv) > 1 and sys.argv[1] == "extra" else ""
old = "path = os.path.abspath(os.path.join(args.out"
assert old in txt; txt = txt.replace(old, extra + old)
txt = txt.replace("import argparse, math, os, sys\n", "import argparse, math, os, sys\nimport time as _tm0; _T0 = _tm0.perf_counter()\n")
open("test_towers.py", "w").write(txt)
print("ok", len(out))
