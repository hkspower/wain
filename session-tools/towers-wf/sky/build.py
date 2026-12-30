src = open("/home/user/wain/tools/blender/render_towers.py").read()
a = src.index("k = H * H\n"); b = src.index("# The camera: low across the water")
pre = '''import time as _time
_t0 = _time.time()
_env = os.environ.get
CLOUDS, HAZE, GLARE = _env("CLOUDS", "1") == "1", _env("HAZE", "1") == "1", _env("GLARE", "0") == "1"
AEROSOL = float(_env("AER", "0")); WB = float(_env("WB", "0")); EXPO = float(_env("EXPO")) if _env("EXPO") else None
'''
post = '''if _env("MAXSTEPS"):
    sc.cycles.volume_max_steps = int(_env("MAXSTEPS")); sc.cycles.volume_step_rate = float(_env("STEPRATE", "4"))
if _env("BIASED"):
    sc.cycles.volume_biased = True
print("[towers] volume settings", sc.cycles.volume_step_rate, sc.cycles.volume_max_steps, sc.cycles.volume_biased)
if _env("SEA_BIG") == "1":
    for o in bpy.data.objects:
        if o.type == "MESH" and o.data.materials and o.data.materials[0] == sea:
            o.scale = (7, 7, 1)
if _env("BORDER"):
    y0, y1 = (float(v) for v in _env("BORDER").split(","))
    sc.render.use_border, sc.render.use_crop_to_border = True, True
    sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = 0.0, 1.0, y0, y1
sc.render.threads_mode = "FIXED"
sc.render.threads = int(_env("THREADS", "3"))
'''
out = src[:a] + pre + open("block_world.py").read() + open("block_air.py").read() + post + src[b:]
out = out.replace('print("[towers] wrote", path)', 'print("[towers] wrote", path, f"in {_time.time() - _t0:.0f}s")')
out = out.replace('f"kuwait-towers-{args.time}.png"', 'f"kuwait-towers-{args.time}{_env(\'TAG\', \'\')}.png"')
out = out.replace("cam_d.sensor_width = 36\n", "cam_d.sensor_width = 36\nif _env('CLIP', '1') == '1':\n    cam_d.clip_end = 1000 * H\n")
out = out.replace("cam_d.lens = 35\n", "cam_d.lens = float(_env('LENS', '35'))\n")
out = out.replace("aim = Vector((0.0, 0.0, 0.5 * H))\n", "aim = Vector((0.0, 0.0, 0.5 * H))\nif _env('AIM'):\n    aim = loc + compass(*(float(v) for v in _env('AIM').split(','))) * H\n")
open("rt_sky.py", "w").write(out)
