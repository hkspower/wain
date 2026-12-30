"""A piece of the saved scene at full 4K size: crop.py <scene.blend> <x0,y0,x1,y1> <out.png> [samples]"""
import bpy, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[1], use_scripts=False); sc=bpy.context.scene; r=sc.render
x0,y0,x1,y1=(float(v) for v in sys.argv[2].split(","))
r.resolution_x,r.resolution_y=3840,2160; r.use_border=r.use_crop_to_border=True
r.border_min_x,r.border_max_x,r.border_min_y,r.border_max_y=x0,x1,1-y1,1-y0
sc.cycles.samples=int(sys.argv[4]) if len(sys.argv)>4 else 24; r.filepath=sys.argv[3]; bpy.ops.render.render(write_still=True)
