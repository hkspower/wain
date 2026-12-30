# Builds a scene and renders nothing: dry.py <script> [its options]
import sys, os
p = sys.argv[1]; src = open(p).read().replace("bpy.ops.render.render(write_still=True)", "print('objects', len(bpy.data.objects), 'faces', sum(len(m.polygons) for m in bpy.data.meshes))")
sys.argv = [p] + sys.argv[2:]; __file__ = p; sys.path.insert(0, os.path.dirname(p)); exec(compile(src, p, "exec"))
