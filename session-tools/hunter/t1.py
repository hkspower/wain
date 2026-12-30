import bpy
print("bpy ok", bpy.app.version_string, flush=True)
import numpy as np
print("numpy ok", np.__version__, flush=True)
import sys, os
print([m for m in sys.builtin_module_names if "vdb" in m.lower()], flush=True)
base=os.path.dirname(bpy.__file__); print(base, [f for f in os.listdir(base) if "vdb" in f.lower()], flush=True)
