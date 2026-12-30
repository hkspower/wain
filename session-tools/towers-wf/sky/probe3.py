import bpy, math, numpy as np, os, sys
from mathutils import Vector
OUT=os.path.dirname(os.path.abspath(__file__))
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine="CYCLES"; sc.cycles.device="CPU"; sc.cycles.samples=16; sc.cycles.use_denoising=False
    sc.render.threads_mode="FIXED"; sc.render.threads=2
    sc.view_settings.view_transform="Raw"
    sc.render.image_settings.file_format="OPEN_EXR"; sc.render.image_settings.color_depth="32"
    w=bpy.data.worlds.new("Sky"); sc.world=w; w.use_nodes=True
    return sc,w
def render(sc,name):
    p=os.path.join(OUT,name+".exr"); sc.render.filepath=p
    bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(p); w,h=im.size
    a=np.array(im.pixels[:],dtype=np.float32).reshape(h,w,4)  # row 0 = bottom
    bpy.data.images.remove(im)
    return a
# --- test A: shadow direction + irradiance
for el,rot in ((30,0),(30,90)):
    sc,w=setup()
    nt=w.node_tree; sky=nt.nodes.new("ShaderNodeTexSky"); sky.sky_type="MULTIPLE_SCATTERING"
    sky.sun_elevation=math.radians(el); sky.sun_rotation=math.radians(rot)
    nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
    m=bpy.data.materials.new("d"); m.use_nodes=True
    b=m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value=(1,1,1,1); b.inputs["Roughness"].default_value=1.0
    b.inputs["Specular IOR Level"].default_value=0.0
    bpy.ops.mesh.primitive_plane_add(size=40); bpy.context.active_object.data.materials.append(m)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0,0,2)); o=bpy.context.active_object; o.scale=(0.5,0.5,4); o.data.materials.append(m)
    cd=bpy.data.cameras.new("c"); cd.type="ORTHO"; cd.ortho_scale=20
    c=bpy.data.objects.new("c",cd); sc.collection.objects.link(c); c.location=(0,0,50); sc.camera=c
    sc.render.resolution_x=sc.render.resolution_y=64
    a=render(sc,f"shadow_{el}_{rot}")
    lum=a[...,:3].mean(axis=2)
    ys,xs=np.nonzero(lum<0.5*np.median(lum))
    # image x -> +X world, row index (bottom=0) -> +Y world
    cx=(xs.mean()-31.5)/64*20; cy=(ys.mean()-31.5)/64*20
    print(f"RESULT el={el} rot={rot}: shadow centroid world xy=({cx:.2f},{cy:.2f}) -> sun is toward ({-cx:.2f},{-cy:.2f}); lit rgb={np.median(a[...,:3].reshape(-1,3),axis=0)}, shadow rgb={a[ys,xs,:3].mean(axis=0) if len(ys) else None}")
