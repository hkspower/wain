import sys
src=open("/home/user/wain/tools/blender/render_towers.py").read()
A=open("blocks.py").read(); B=open("block_lights.py").read(); C=open("block_cam.py").read()
# args
src=src.replace('ap.add_argument("--preview", action="store_true")','ap.add_argument("--preview", action="store_true")\nap.add_argument("--lens", type=float, default=50.0, help="focal length in mm on a 36 mm sensor")\nap.add_argument("--nobloom", action="store_true")\nap.add_argument("--crop", default="")')
assert "top = H\n" in src
src=src.replace("top = H\n","top = H\n"+A,1)
old_l='''    area("sodium", (-1.2 * H, -1.6 * H, 0.9 * H), (0, 0, 0.45 * H), 45.0 * k, 0.6 * H, (1.0, 0.66, 0.24))
    area("rim", (1.6 * H, 0.8 * H, 0.7 * H), (0, 0, 0.55 * H), 12.0 * k, 0.5 * H, (0.55, 0.7, 1.0))
    area("sky", (0, 0, 4 * H), (0, 0, 0), 0.25 * k, 3 * H, (0.45, 0.55, 0.9))
'''
assert old_l in src
new_l='''    area("sodium", (-1.2 * H, -1.6 * H, 0.9 * H), (0, 0, 0.45 * H), SODIUM * k, 0.6 * H, (1.0, 0.66, 0.24))
    area("sky", (0, 0, 4 * H), (0, 0, 0), 0.25 * k, 3 * H, (0.45, 0.55, 0.9))
'''+B
src=src.replace(old_l,new_l)
i=src.index("# The camera: low across the water"); j=src.index("path = os.path.abspath")
src=src[:i]+C+src[j:]
src=src.replace('bpy.ops.render.render(write_still=True)','''if args.nobloom:
    sc.compositing_node_group = None
if args.crop:
    x0, x1, y0, y1 = (float(v) for v in args.crop.split(","))
    sc.render.use_border = True
    sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = x0, x1, y0, y1
bpy.ops.render.render(write_still=True)''')
src=src.replace('ap.add_argument("--nobloom", action="store_true")','ap.add_argument("--nobloom", action="store_true")\nap.add_argument("--sunoff", type=float, default=None)')
old_s="so.rotation_euler = (math.radians(74 if morning else 38), 0, math.radians(120 if morning else -40))"
assert old_s in src
src=src.replace(old_s, old_s+"\n    if args.sunoff is not None:\n        so.rotation_euler[2] = math.radians(args.azimuth + args.sunoff)")
tun=open("tuning.py").read()
src=src.replace("sc = bpy.context.scene\n","sc = bpy.context.scene\n"+tun,1)
open("rt.py","w").write(src)
