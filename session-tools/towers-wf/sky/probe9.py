import bpy, math, numpy as np, os
OUT=os.path.dirname(os.path.abspath(__file__))
def sun_position(lat, day, solar_hour):
    dec = math.radians(23.44) * math.sin(2 * math.pi * (284 + day) / 365); ha = math.radians(15 * (solar_hour - 12)); la = math.radians(lat)
    el = math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(ha))
    az = math.atan2(-math.cos(dec) * math.sin(ha), math.sin(dec) * math.cos(la) - math.cos(dec) * math.sin(la) * math.cos(ha))
    return math.degrees(el), math.degrees(az) % 360
for name, hour, aer in (("morning", 6.2, 3.0), ("afternoon", 15.0, 1.3)):
    el, az = sun_position(29.39, 172, hour)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene; sc.render.engine="CYCLES"; sc.cycles.device="CPU"; sc.cycles.samples=4; sc.cycles.use_denoising=False
    sc.render.threads_mode="FIXED"; sc.render.threads=2; sc.view_settings.view_transform="Raw"
    sc.render.image_settings.file_format="OPEN_EXR"; sc.render.image_settings.color_depth="32"
    w=bpy.data.worlds.new("Sky"); sc.world=w; w.use_nodes=True; nt=w.node_tree
    sky=nt.nodes.new("ShaderNodeTexSky"); sky.sky_type="MULTIPLE_SCATTERING"; sky.sun_elevation=math.radians(el); sky.sun_rotation=0.0; sky.sun_disc=False
    sky.aerosol_density=aer; sky.altitude=10.0
    nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
    cd=bpy.data.cameras.new("c"); cd.type="PANO"; cd.panorama_type="EQUIRECTANGULAR"
    c=bpy.data.objects.new("c",cd); sc.collection.objects.link(c); c.rotation_euler=(math.radians(90),0,0); sc.camera=c
    sc.render.resolution_x=720; sc.render.resolution_y=360
    p=os.path.join(OUT,"p9.exr"); sc.render.filepath=p; bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(p); a=np.array(im.pixels[:],dtype=np.float32).reshape(360,720,4); bpy.data.images.remove(im); os.remove(p)
    def px(rel, e):   # rel = bearing minus the sun's bearing (clockwise positive = +X side of the pano = right of centre)
        r=int(round((e+90)*2-0.5)); cc=int(round((180+rel)*2))%720; return np.round(a[r, cc, :3], 2)
    print(f"HORIZON {name}: sun el {el:.1f} az {az:.1f} aerosol {aer}")
    for bearing in (123, 150, 177):
        rel=((bearing-az+180)%360)-180
        print(f"   view bearing {bearing} (sun {rel:+.0f} deg): elev 0.7 -> {px(rel,0.75)}  elev 3 -> {px(rel,3)}  elev 10 -> {px(rel,10)}  elev 25 -> {px(rel,25)}")
