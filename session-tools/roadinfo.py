import bpy, sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
for o in bpy.context.scene.objects:
    if o.type != "MESH": continue
    xs=[(o.matrix_world @ v.co) for v in o.data.vertices]
    mn=[min(p[i] for p in xs) for i in range(3)]; mx=[max(p[i] for p in xs) for i in range(3)]
    print(o.name, [round(x,2) for x in mn], [round(x,2) for x in mx])
    if o.name.startswith("road-dash"):
        import collections
        c=collections.Counter(round(p.x,1) for p in xs)
        print("  dash x:", sorted(c)[:40])
import collections
for o in bpy.context.scene.objects:
    if o.type=="MESH" and o.name.startswith("road-dash"):
        xs=sorted(set(round((o.matrix_world @ v.co).x,1) for v in o.data.vertices))
        groups=[[xs[0]]]
        for x in xs[1:]:
            if x-groups[-1][-1]>0.6: groups.append([x])
            else: groups[-1].append(x)
        print("DASH LINES:", [round(sum(g)/len(g),1) for g in groups])
    if o.type=="MESH" and o.name in ("road","road-line","road-line.001"):
        xs=[(o.matrix_world @ v.co).x for v in o.data.vertices]
        print(o.name,"x", round(min(xs),1), round(max(xs),1))
