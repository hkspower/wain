import bpy, math, numpy as np, os
from mathutils import Vector
OUT=os.path.dirname(os.path.abspath(__file__))
def run(label, scaled=True, flags=True, incoming=False, size=46000.0, thick=172.0, sigma=2.8e-4, apply=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine="CYCLES"; sc.cycles.device="CPU"; sc.cycles.samples=16; sc.cycles.use_denoising=False
    sc.render.threads_mode="FIXED"; sc.render.threads=2
    sc.view_settings.view_transform="Raw"
    sc.render.image_settings.file_format="OPEN_EXR"; sc.render.image_settings.color_depth="32"
    w=bpy.data.worlds.new("W"); sc.world=w; w.use_nodes=True
    w.node_tree.nodes["Background"].inputs["Color"].default_value=(0,0,1,1)   # blue world, strength 1
    # ground: green emissive plane (radiance 1 in G) so distance along it is known
    m=bpy.data.materials.new("g"); m.use_nodes=True; nt=m.node_tree; nt.nodes.remove(nt.nodes["Principled BSDF"])
    e=nt.nodes.new("ShaderNodeEmission"); e.inputs["Color"].default_value=(0,1,0,1); nt.links.new(e.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    bpy.ops.mesh.primitive_plane_add(size=60000.0, location=(0,0,0)); bpy.context.active_object.data.materials.append(m)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0,0,thick/2-5))
    air=bpy.context.active_object; air.scale=(size,size,thick)
    if apply:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if flags:
        air.visible_diffuse=air.visible_glossy=air.visible_transmission=False
        air.visible_volume_scatter=air.visible_shadow=False
    hm=bpy.data.materials.new("haze"); hm.use_nodes=True; ht=hm.node_tree; ht.nodes.remove(ht.nodes["Principled BSDF"])
    glow=ht.nodes.new("ShaderNodeEmission"); glow.inputs["Color"].default_value=(1,0,0,1); glow.inputs["Strength"].default_value=sigma
    if incoming:
        geo=ht.nodes.new("ShaderNodeNewGeometry"); vm=ht.nodes.new("ShaderNodeVectorMath"); vm.operation="ABSOLUTE"
        mx=ht.nodes.new("ShaderNodeMix"); mx.data_type="RGBA"; mx.inputs["A"].default_value=(1,0,0,1); mx.inputs["B"].default_value=(1,0,0,1)
        ht.links.new(geo.outputs["Incoming"], vm.inputs[0]); sp=ht.nodes.new("ShaderNodeSeparateXYZ"); ht.links.new(vm.outputs[0], sp.inputs[0]); ht.links.new(sp.outputs[0], mx.inputs["Factor"])
        ht.links.new(mx.outputs["Result"], glow.inputs["Color"])
    dim=ht.nodes.new("ShaderNodeVolumeAbsorption"); dim.inputs["Color"].default_value=(0,0,0,1); dim.inputs["Density"].default_value=sigma
    add=ht.nodes.new("ShaderNodeAddShader"); ht.links.new(glow.outputs[0], add.inputs[0]); ht.links.new(dim.outputs[0], add.inputs[1])
    ht.links.new(add.outputs[0], ht.nodes["Material Output"].inputs["Volume"])
    air.data.materials.append(hm)
    cd=bpy.data.cameras.new("c"); cd.lens=35; cd.sensor_width=36; cd.clip_end=1e6
    c=bpy.data.objects.new("c",cd); sc.collection.objects.link(c); c.location=(0,0,13.8); c.rotation_euler=(math.radians(90),0,0); sc.camera=c
    sc.render.resolution_x=8; sc.render.resolution_y=540
    p=os.path.join(OUT,"p8.exr"); sc.render.filepath=p
    bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(p); a=np.array(im.pixels[:],dtype=np.float32).reshape(540,8,4); bpy.data.images.remove(im); os.remove(p)
    half=math.atan(18/35*540/960)  # vertical half fov for 960x540 aspect... here aspect differs: sensor fit
    out=[]
    # vertical fov: sensor fit AUTO -> horizontal for portrait? compute from pixel: use tan mapping with sensor fit on the larger side (height)
    tanh=18/35
    for row in (100, 200, 250, 262, 268, 272, 290, 400):
        t=( (row+0.5)/540*2-1)*tanh   # tan of elevation
        d = 13.8/(-t) if t<0 else (thick-5-13.8)/t
        dist = d*math.sqrt(1+t*t)
        T=math.exp(-sigma*min(dist, 1e9))
        out.append(f"row{row} elev={math.degrees(math.atan(t)):6.2f} dist={dist:9.0f} expect R={1-T:.3f} got RGB={np.round(a[row].mean(axis=0)[:3],3)}")
    print("RESULT", label); [print("   ", o) for o in out]
run("scaled object, camera-only flags")
run("scaled object, all rays visible", flags=False)
run("scale applied, camera-only flags", apply=True)
run("scaled, flags, Incoming-driven colour", incoming=True)
