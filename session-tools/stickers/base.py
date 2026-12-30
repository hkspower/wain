"""The hero renderer's own functions, without its main loop."""
import sys
SRC = open("/home/user/wain/tools/blender/render_flagship.py").read(); SRC = SRC[:SRC.index("recs = {r[")].replace("sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))", 'sys.path.insert(0, "/home/user/wain/tools/blender")')
