PAIRS = [
('''def building(cx, cy, hw, hd, height, yaw):
    global nb
    b, ca, sa = len(V), math.cos(yaw), math.sin(yaw)
    foot = [(cx + ca * sx * hw - sa * sy * hd, cy + sa * sx * hw + ca * sy * hd) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    V.extend([(x, y, ZT) for x, y in foot] + [(x, y, ZT + height) for x, y in foot])
    for k_ in range(4):
        j = (k_ + 1) % 4
        u0 = (nb * 256.0 + k_ * 64.0) * m
        u1 = u0 + 2.0 * (hw if k_ % 2 == 0 else hd)
        quad(b + k_, b + j, b + 4 + j, b + 4 + k_, 0, ((u0, 0), (u1, 0), (u1, height), (u0, height)))
    quad(b + 4, b + 5, b + 6, b + 7, 0, ((nb * 256.0 * m, -9.0 * m),) * 4)
    nb += 1
''', '''def box_on(cx, cy, hw, hd, z0, height, yaw, windows=True):
    """Four walls and a roof. Without windows the walls take the roof's part of the UV map (v < 0)."""
    b, ca, sa = len(V), math.cos(yaw), math.sin(yaw)
    foot = [(cx + ca * sx * hw - sa * sy * hd, cy + sa * sx * hw + ca * sy * hd) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    V.extend([(x, y, z0) for x, y in foot] + [(x, y, z0 + height) for x, y in foot])
    v0 = 0.0 if windows else -height - 9.0 * m
    for k_ in range(4):
        j = (k_ + 1) % 4
        u0 = (nb * 256.0 + k_ * 64.0) * m
        u1 = u0 + 2.0 * (hw if k_ % 2 == 0 else hd)
        quad(b + k_, b + j, b + 4 + j, b + 4 + k_, 0, ((u0, v0), (u1, v0), (u1, v0 + height), (u0, v0 + height)))
    quad(b + 4, b + 5, b + 6, b + 7, 0, ((nb * 256.0 * m, -9.0 * m),) * 4)
def building(cx, cy, hw, hd, height, yaw):
    global nb
    box_on(cx, cy, hw, hd, ZT, height, yaw)
    # What breaks a skyline up: a plant room or stair head on most roofs, a set-back crown on the tall ones.
    if height > 60.0 * m and rng.random() < 0.7:
        crown = height * rng.uniform(0.06, 0.16)
        box_on(cx, cy, hw * 0.68, hd * 0.68, ZT + height, crown, yaw)
        if rng.random() < 0.5:
            box_on(cx, cy, hw * 0.12, hd * 0.12, ZT + height + crown, crown * rng.uniform(0.8, 1.6), yaw, windows=False)
    elif rng.random() < 0.65:
        ox, oy = rng.uniform(-0.4, 0.4) * hw, rng.uniform(-0.4, 0.4) * hd
        box_on(cx + math.cos(yaw) * ox - math.sin(yaw) * oy, cy + math.sin(yaw) * ox + math.cos(yaw) * oy,
               hw * rng.uniform(0.2, 0.45), hd * rng.uniform(0.2, 0.45), ZT + height, rng.uniform(2.5, 5.0) * m, yaw, windows=False)
    nb += 1
'''),
('''# The model's own island: its rim is now inside the ground, and its plaza takes the promenade's paving colour.
for o in towers:
    for c in [o] + list(o.children_recursive):
        if c.type != "MESH":
            continue
        bb = [c.matrix_world @ Vector(p_) for p_ in c.bound_box]
        ext = [max(p_[i] for p_ in bb) - min(p_[i] for p_ in bb) for i in range(3)]
        if ext[2] < 4.0 * m and max(ext[0], ext[1]) > 60.0 * m:
            for slot in c.material_slots:
                pbsdf = slot.material.node_tree.nodes["Principled BSDF"]
                pbsdf.inputs["Base Color"].default_value = (0.42, 0.38, 0.32, 1)
                pbsdf.inputs["Roughness"].default_value = 0.8
                print("[towers] plaza paving on", c.name, slot.material.name)
''', '''# The model's own island (its wide flat meshes, found by size): the rim is now inside the ground, and
# the plaza takes the promenade's paving colour.
for c in tower_meshes:
    ext = wbox(c)[1] - wbox(c)[0]
    if ext.z < 4.0 * m and max(ext.x, ext.y) > 60.0 * m:
        for slot in c.material_slots:
            paved = pbsdf(slot.material)
            paved.inputs["Base Color"].default_value = (0.42, 0.38, 0.32, 1)
            paved.inputs["Roughness"].default_value = 0.8
            print("[towers] plaza paving on", c.name, slot.material.name)
'''),
("exposure, white_balance, visibility = (1.5, 6200.0, 7000.0) if morning else (-0.15, 6500.0, 14000.0)", "exposure, white_balance, visibility = (1.5, 6200.0, 7000.0) if morning else (-0.15, 6500.0, 10000.0)"),
]
