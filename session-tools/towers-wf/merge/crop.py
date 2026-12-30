"""crop.py <png> <out> x0 y0 x1 y1 scale: an enlarged crop, for looking closely at a preview."""
import sys, bpy
src, dst = sys.argv[1], sys.argv[2]
x0, y0, x1, y1, k = map(int, sys.argv[3:8])
im = bpy.data.images.load(src)
w, h = im.size
import numpy as np
px = np.empty(w * h * 4, dtype=np.float32)
im.pixels.foreach_get(px)
px = px.reshape(h, w, 4)[::-1]          # top row first
cut = px[y0:y1, x0:x1]
cut = np.repeat(np.repeat(cut, k, axis=0), k, axis=1)[::-1]
out = bpy.data.images.new("crop", cut.shape[1], cut.shape[0])
out.pixels.foreach_set(np.ascontiguousarray(cut).ravel())
out.filepath_raw, out.file_format = dst, "PNG"
out.save()
