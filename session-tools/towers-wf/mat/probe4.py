import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
ng=bpy.data.node_groups.new("Comp","CompositorNodeTree")
g=ng.nodes.new("CompositorNodeGlare")
for sock in ("Type","Quality"):
    ok=[]
    for v in ("Bloom","Fog Glow","Streaks","Ghosts","Simple Star","Sun Beams","Kernel","BLOOM","FOG_GLOW","High","Medium","Low","HIGH"):
        try:
            g.inputs[sock].default_value=v; ok.append((v, g.inputs[sock].default_value))
        except Exception as e: pass
    print(sock, ok)
o=ng.nodes.new("NodeGroupOutput")
s=ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
print("out inputs", [(i.name,i.type) for i in o.inputs])
sc.compositing_node_group=ng
print("assigned", sc.compositing_node_group.name, "render.use_compositing", sc.render.use_compositing)
for vt in ("ACES 1.3","AgX","Filmic","Standard","Khronos PBR Neutral","ACES 2.0"):
    try:
        sc.view_settings.view_transform=vt; print("VT ok", vt)
        looks=[]
        for lk in ("None","AgX - Punchy","AgX - Medium High Contrast","Medium High Contrast","High Contrast","Punchy"):
            try: sc.view_settings.look=lk; looks.append(lk)
            except Exception as e: pass
        print("   looks", looks)
    except Exception as e: print("VT fail", vt, str(e)[:200])
print("display", sc.display_settings.display_device)
ld=ng.nodes.new("CompositorNodeLensdist")
for v in ("Radial","Horizontal","Projector"):
    try: ld.inputs["Type"].default_value=v; print("lens type ok", v)
    except Exception as e: print("lens type fail", v)
for idn in ("CompositorNodeFilmGrain","CompositorNodeVignette","CompositorNodeColorBalance","CompositorNodeExposure","CompositorNodeCurveRGB","CompositorNodeHueSat","CompositorNodeBrightContrast"):
    try:
        n=ng.nodes.new(idn); print("OK", idn, [(i.name,i.type) for i in n.inputs])
    except Exception as e: print("FAIL", idn)
print([x for x in dir(bpy.types) if x.startswith("CompositorNode")][:200])
