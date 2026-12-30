import bpy, math, numpy as np, os, sys
OUT=os.path.dirname(os.path.abspath(__file__))
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine="CYCLES"; sc.cycles.device="CPU"; sc.cycles.samples=4; sc.cycles.use_denoising=False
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
cases=[]
for typ in ("MULTIPLE_SCATTERING","SINGLE_SCATTERING"):
  for el in (12.0, 49.5, -6.0):
    for aer in (1.0, 3.0, 6.0):
        if typ=="SINGLE_SCATTERING" and aer!=3.0: continue
        cases.append((typ,el,aer))
for typ,el,aer in cases:
    sc,w=setup()
    nt=w.node_tree; sky=nt.nodes.new("ShaderNodeTexSky"); sky.sky_type=typ
    sky.sun_elevation=math.radians(el); sky.sun_rotation=0.0; sky.sun_disc=False
    sky.aerosol_density=aer; sky.altitude=10.0
    nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
    cd=bpy.data.cameras.new("c"); cd.type="PANO"; cd.panorama_type="EQUIRECTANGULAR"
    c=bpy.data.objects.new("c",cd); sc.collection.objects.link(c); c.rotation_euler=(math.radians(90),0,0); sc.camera=c
    sc.render.resolution_x=360; sc.render.resolution_y=180
    a=render(sc,"pano")
    # row r (0=bottom): elevation = -90 + (r+0.5); col: centre = camera forward (+Y = sun azimuth)
    def px(az,e):
        r=int(round(e+90-0.5)); r=min(max(r,0),179)
        cc=int(round(180+az))%360
        return a[r,cc,:3]
    print(f"CASE {typ} el={el} aerosol={aer}")
    for e in (-30,-5,-1,0.6,2,5,10,20,45,89):
        print("   elev %5.1f | toward sun %s | 90deg %s | opposite %s" % (e, np.round(px(0,e),2), np.round(px(90,e),2), np.round(px(180,e),2)))
    # check where max is with disc on quickly: which column side is +X
sc,w=setup()
nt=w.node_tree; sky=nt.nodes.new("ShaderNodeTexSky"); sky.sun_elevation=math.radians(30); sky.sun_rotation=math.radians(90); sky.sun_disc=False
nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
cd=bpy.data.cameras.new("c"); cd.type="PANO"; cd.panorama_type="EQUIRECTANGULAR"
c=bpy.data.objects.new("c",cd); sc.collection.objects.link(c); c.rotation_euler=(math.radians(90),0,0); sc.camera=c
sc.render.resolution_x=360; sc.render.resolution_y=180
a=render(sc,"pano"); lum=a[...,:3].sum(axis=2); r,cidx=np.unravel_index(lum.argmax(),lum.shape)
print("PANO check: sun at +X (rot 90, el 30) -> brightest row",r,"col",cidx,"(col 270 means +X is to the right of centre)")
