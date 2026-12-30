# ======================================================================= BLOCK C: camera
# A photographer on a boat off the headland: eye two and a half metres over the water, a 50 mm lens
# on a full-frame body, the camera held dead level and the lens shifted up, as an architectural
# photographer would, so the three shafts stay vertical. The distance is solved from the frame:
# the horizon on the lower quarter line, the tallest spire whole with a tenth of the frame above it,
# the main tower on a third.
HORIZON, HEADROOM, THIRD = 0.24, 0.09, 1.0 / 3.0
cam_d = bpy.data.cameras.new("Cam")
cam_d.sensor_width = 36
cam_d.lens = args.lens
cam_d.clip_start, cam_d.clip_end = 0.5, 200 * H
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
aspect = args.height / args.width
eye = 0.02 * H
az = math.radians(args.azimuth)
fwd = Vector((-math.sin(az), math.cos(az), 0.0))      # from the camera toward the towers, level
right = Vector((fwd.y, -fwd.x, 0.0))
lo, hi = wbox(shafts[0])
main_xy = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0.0))
zoom = cam_d.lens / cam_d.sensor_width
depth = zoom * (H - eye) / ((1.0 - HEADROOM - HORIZON) * aspect)   # camera to the tallest tower
loc = -fwd * (depth - main_xy.dot(fwd)) + Vector((0.0, 0.0, eye))
cam.location = loc
cam.rotation_euler = fwd.to_track_quat("-Z", "Y").to_euler()
side = main_xy.dot(right)   # the main tower left or right of the group as seen from here
cam_d.shift_y = (0.5 - HORIZON) * aspect
cam_d.shift_x = 0.5 + zoom * side / depth - (THIRD if side < 0 else 1.0 - THIRD)
# f/8 by day, f/4 for the night exposure, focused on the main tower. At this distance everything past
# a few boat lengths is sharp, as it would be; only something right under the lens goes soft.
cam_d.dof.use_dof = True
cam_d.dof.focus_distance = depth
cam_d.dof.aperture_fstop = 4.0 if args.time == "night" else 8.0
cam_d.dof.aperture_blades = 7
print(f"[towers] camera {cam_d.lens:.0f} mm, {depth:.0f} m off the main tower, eye {eye:.1f} m")
# ======================================================================= END BLOCK C
