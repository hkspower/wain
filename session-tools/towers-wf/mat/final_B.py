    area("sodium", (-1.2 * H, -1.6 * H, 0.9 * H), (0, 0, 0.45 * H), 10.0 * k, 0.6 * H, (1.0, 0.66, 0.24))
    area("sky", (0, 0, 4 * H), (0, 0, 0), 0.25 * k, 3 * H, (0.45, 0.55, 0.9))
    # ------------------------------------------------------------------ BLOCK B: night floodlighting
    # How the towers are really lit: the third tower is a lighting mast whose floods rake the two
    # spheres it can see, and floods on the ground wash the shafts and the undersides. Cool white on
    # the enamel so its blues survive, warm on the concrete.
    MAST_FLOOD, GROUND_FLOOD, SHAFT_WASH, SHAFT_GRAZE = 45.0, 22.0, 6.0, 6.0   # irradiance on target; watts follow from distance
    COOL, WARM = (0.88, 0.95, 1.0), (1.0, 0.84, 0.62)
    def spot(name, loc, target, watts, cone, color, blend=0.4, soft=0.5):
        d = bpy.data.lights.new(name, "SPOT")
        d.energy, d.color = watts, color
        d.spot_size, d.spot_blend = cone, blend
        d.shadow_soft_size = soft * m
        o = bpy.data.objects.new(name, d)
        sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    def cover(src, centre, radius, margin=1.12):
        """The cone that just covers a sphere from src, and the distance to it."""
        dist = (centre - src).length
        return 2 * math.asin(min(0.9, margin * radius / dist)), dist
    balls = []
    for o in sphere_objs:
        lo, hi = wbox(o)
        balls.append(((lo + hi) / 2, (hi.z - lo.z) / 2))
    # From the mast: one flood per sphere, leaving from the lamp ring the model already has.
    lamp_objs = roles.get("flood", [])
    if lamp_objs:
        mast = sum(((wbox(o)[0] + wbox(o)[1]) / 2 for o in lamp_objs), Vector()) / len(lamp_objs)
    else:
        lo, hi = wbox(shafts[-1])
        mast = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z - 0.045 * H))
    for i, (c, r) in enumerate(balls):
        src = mast + (c - mast).normalized() * 0.03 * H
        cone, dist = cover(src, c, r)
        spot(f"mast{i}", src, c, MAST_FLOOD * dist * dist, cone, COOL)
    # From the grounds: two floods well back on the camera's side, low enough to reach most of the way
    # up each sphere, and two close in behind for the rim.
    gz = 0.055 * H
    view = math.radians(args.azimuth) - math.pi / 2   # the bearing of the camera from the towers
    for i, (c, r) in enumerate(balls):
        for j, (da, ring, gain) in enumerate(((-48, 0.85, 1.0), (38, 0.85, 0.8), (135, 0.30, 0.5), (-140, 0.30, 0.5))):
            a = view + math.radians(da)
            src = Vector((c.x + ring * H * math.cos(a), c.y + ring * H * math.sin(a), gz))
            cone, dist = cover(src, c, r)
            spot(f"up{i}{j}", src, c, gain * GROUND_FLOOD * dist * dist, cone, COOL)
    # The shafts: a warm wash from the same ring, even from foot to spire, and a pair of grazers close
    # in at each foot for the pool of light the real ones stand in.
    for i, o in enumerate(shafts):
        lo, hi = wbox(o)
        axis = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0.0))
        foot, tip = axis + Vector((0.0, 0.0, lo.z)), axis + Vector((0.0, 0.0, hi.z))
        for j, da in enumerate((-48, 38)):
            a = view + math.radians(da)
            src = axis + Vector((0.85 * H * math.cos(a), 0.85 * H * math.sin(a), gz))
            tgt = (foot + tip) / 2
            beam = (tgt - src).normalized()
            cone = 2.3 * max(beam.angle((foot - src).normalized()), beam.angle((tip - src).normalized()))
            spot(f"wash{i}{j}", src, tgt, SHAFT_WASH * (tgt - src).length_squared, cone, WARM, blend=0.5)
        for j, da in enumerate((-65, 70)):
            a = view + math.radians(da)
            src = axis + Vector((0.09 * H * math.cos(a), 0.09 * H * math.sin(a), gz))
            tgt = axis + Vector((0.0, 0.0, gz))
            spot(f"graze{i}{j}", src, tgt, SHAFT_GRAZE * (tgt - src).length_squared, math.radians(85), WARM, blend=1.0)
    # ------------------------------------------------------------------ END BLOCK B
