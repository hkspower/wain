import sys
sys.argv=["x","--out",sys.argv[0]+"_t","--preview","--samples","8"]
src=open("/home/user/wain/tools/blender/render_emblem.py").read()
src=src.replace('ember = mat_ember("ember")','ember = mat_ember("ember")\nTEST=True')
src=src.replace('os.makedirs(args.out','bpy.data.materials["ink"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value=(1,0,0,1)\nos.makedirs(args.out')
exec(compile(src,"emblem","exec"))
