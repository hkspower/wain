# test-only hooks (not part of the main block)
if os.environ.get("ZOOM"):
    x0, y0, x1, y1 = [float(v) for v in os.environ["ZOOM"].split(",")]
    sc.render.resolution_x, sc.render.resolution_y = 3840, 2160
    sc.render.use_border, sc.render.use_crop_to_border = True, True
    sc.render.border_min_x, sc.render.border_min_y, sc.render.border_max_x, sc.render.border_max_y = x0, y0, x1, y1
if os.environ.get("GLITTER") and morning:
    # OPTIONAL CHANGE under test: a low sun ahead of the camera and to its left, over the open sea
    sa, se = azr + math.radians(20.0), math.radians(9.0)
    so.rotation_euler = Vector((-math.sin(sa) * math.cos(se), math.cos(sa) * math.cos(se), math.sin(se))).to_track_quat("Z", "Y").to_euler()
import time as _tm
print("[towers] python wall-clock so far", round(_tm.perf_counter() - _T0, 1), "s")
