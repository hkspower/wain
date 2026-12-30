import json, struct, numpy as np
P = '/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/sharq/glb/scene.glb'
f = open(P, 'rb'); magic, ver, total = struct.unpack('<4sII', f.read(12))
ln, typ = struct.unpack('<I4s', f.read(8)); J = json.loads(f.read(ln)); ln2, typ2 = struct.unpack('<I4s', f.read(8)); BIN_OFF = f.tell()
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def acc(i):
    a = J['accessors'][i]; bv = J['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    off = BIN_OFF + bv.get('byteOffset', 0) + a.get('byteOffset', 0); stride = bv.get('byteStride', 0)
    f.seek(off)
    if stride and stride != dt.itemsize*n:
        raw = np.frombuffer(f.read(stride*a['count']), dtype=np.uint8).reshape(a['count'], stride)[:, :dt.itemsize*n].copy()
        return raw.view(dt).reshape(a['count'], n)
    return np.frombuffer(f.read(dt.itemsize*n*a['count']), dtype=dt).reshape(a['count'], n)
def node_matrix(nd):
    if 'matrix' in nd: return np.array(nd['matrix'], float).reshape(4, 4).T
    M = np.eye(4)
    if 'scale' in nd: M = np.diag(list(nd['scale'])+[1.0]) @ M
    if 'rotation' in nd:
        x, y, z, w = nd['rotation']; R = np.eye(4)
        R[:3, :3] = [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]
        M = R @ M
    if 'translation' in nd: T = np.eye(4); T[:3, 3] = nd['translation']; M = T @ M
    return M
parent = {}
for i, nd in enumerate(J['nodes']):
    for c in nd.get('children', []): parent[c] = i
def world(i):
    M = node_matrix(J['nodes'][i])
    while i in parent: i = parent[i]; M = node_matrix(J['nodes'][i]) @ M
    return M
def mesh_world(name):
    """triangles (n,3,3) in the Blender frame (x, -z, y) for every node with this name"""
    out = []
    for i, nd in enumerate(J['nodes']):
        if nd.get('name') == name and 'mesh' in nd:
            M = world(i)
            for pr in J['meshes'][nd['mesh']]['primitives']:
                v = acc(pr['attributes']['POSITION']).astype(float); v = (M @ np.c_[v, np.ones(len(v))].T).T[:, :3]
                v = np.c_[v[:, 0], -v[:, 2], v[:, 1]]
                idx = acc(pr['indices']).reshape(-1, 3) if 'indices' in pr else np.arange(len(v)).reshape(-1, 3)
                out.append(v[idx])
    return np.concatenate(out) if out else np.zeros((0, 3, 3))
if __name__ == '__main__':
    names = sorted({nd.get('name') for nd in J['nodes'] if 'mesh' in nd})
    print(len(names), 'mesh node names; road-ish:', [n for n in names if n.startswith(('road', 'street', 'kerb', 'mesh', 'brake'))])
    print('parents used:', len(parent), 'root nodes', len(J['scenes'][0]['nodes']))
