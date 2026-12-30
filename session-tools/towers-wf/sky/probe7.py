import bpy, math, numpy as np, os
OUT=os.path.dirname(os.path.abspath(__file__))
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine="CYCLES"; sc.cycles.device="CPU"; sc.cycles.samples=8; sc.cycles.use_denoising=False
    sc.render.threads_mode="FIXED"; sc.render.threads=2
    sc.view_settings.view_transform="Raw"
    sc.render.image_settings.file_format="OPEN_EXR"; sc.render.image_settings.color_depth="32"
    w=bpy.data.worlds.new("Sky"); sc.world=w; w.use_nodes=True
    return sc,w
def render(sc,name):
    p=os.path.join(OUT,name+".exr"); sc.render.filepath=p
    bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(p); w,h=im.size
    a=np.array(im.pixels[:],dtype=np.float32).reshape(h,w,4)
    bpy.data.images.remove(im); os.remove(p)
    return a
def pano(sc):
    cd=bpy.data.cameras.new("c"); cd.type="PANO"; cd.panorama_type="EQUIRECTANGULAR"
    c=bpy.data.objects.new("c",cd); sc.collection.objects.link(c); c.rotation_euler=(math.radians(90),0,0); sc.camera=c
    sc.render.resolution_x=360; sc.render.resolution_y=180
def px(a,az,e):
    r=int(round(e+90-0.5)); r=min(max(r,0),179); return np.round(a[r,int(round(180+az))%360,:3],2)
# (1) does a linked Vector reach the new sky model? mirror the lower hemisphere with abs(z)
sc,w=setup(); nt=w.node_tree
sky=nt.nodes.new("ShaderNodeTexSky"); sky.sky_type="MULTIPLE_SCATTERING"; sky.sun_elevation=math.radians(30); sky.sun_rotation=0; sky.sun_disc=False
tc=nt.nodes.new("ShaderNodeTexCoord"); sp=nt.nodes.new("ShaderNodeSeparateXYZ"); ab=nt.nodes.new("ShaderNodeMath"); ab.operation="ABSOLUTE"; cb=nt.nodes.new("ShaderNodeCombineXYZ")
nt.links.new(tc.outputs["Generated"],sp.inputs[0]); nt.links.new(sp.outputs["X"],cb.inputs["X"]); nt.links.new(sp.outputs["Y"],cb.inputs["Y"]); nt.links.new(sp.outputs["Z"],ab.inputs[0]); nt.links.new(ab.outputs[0],cb.inputs["Z"])
try:
    l=nt.links.new(cb.outputs["Vector"], sky.inputs["Vector"]); print("link made", l.is_valid, "muted", l.is_muted)
except Exception as e: print("LINK ERR", e)
nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
pano(sc); a=render(sc,"p7a")
print("MIRROR TEST elev +10:", px(a,0,10), px(a,90,10), " elev -10:", px(a,0,-10), px(a,90,-10), "(equal rows => the Vector input works)")
# (2) Incoming in a volume shader
sc,w=setup(); nt=w.node_tree; nt.nodes["Background"].inputs["Color"].default_value=(0,0,0,1)
bpy.ops.mesh.primitive_cube_add(size=200); o=bpy.context.active_object
m=bpy.data.materials.new("v"); m.use_nodes=True; mt=m.node_tree; mt.nodes.remove(mt.nodes["Principled BSDF"])
geo=mt.nodes.new("ShaderNodeNewGeometry"); em=mt.nodes.new("ShaderNodeEmission"); ab=mt.nodes.new("ShaderNodeVolumeAbsorption"); add=mt.nodes.new("ShaderNodeAddShader")
mt.links.new(geo.outputs["Incoming"], em.inputs["Color"]); em.inputs["Strength"].default_value=0.05
ab.inputs["Density"].default_value=0.05; ab.inputs["Color"].default_value=(0,0,0,1)
mt.links.new(em.outputs[0],add.inputs[0]); mt.links.new(ab.outputs[0],add.inputs[1]); mt.links.new(add.outputs[0], mt.nodes["Material Output"].inputs["Volume"])
o.data.materials.append(m)
pano(sc); a=render(sc,"p7b")
print("INCOMING TEST looking +Y (az 0):", px(a,0,0), " looking +X (az 90):", px(a,90,0), " looking -Y:", px(a,180,0), " looking up:", px(a,0,89), " (emission colour = Incoming vector; saturates at strength/density = 1)")
