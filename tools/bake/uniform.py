"""Transfers the folds of the 800,000 triangle athlete scan onto the game mesh.

Both meshes share one UV layout, so the detailed surface is drawn into the atlas
and stored relative to the light surface: a true tangent-space normal map.
The first step cuts the body out of the scan again and keeps the bone weights.
Usage: python uniform.py cut  <female-soldier.glb> <public/assets> <old athlete folder> <raw folder>
       node scans.mjs ... athlete
       python uniform.py bake <female-soldier.glb> <public/assets> <old athlete folder>
The old athlete folder is public/assets as it was in commit 3870cee: athlete.mesh, athlete.skin and uniform2-b.avif.
"""
import io, json, struct, sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
F = np.float32; SIZE = 2048
step = sys.argv[1]; b = open(sys.argv[2], 'rb').read(); out = Path(sys.argv[3]); past = Path(sys.argv[4])
n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); base = 28 + n
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    T = {5126: F, 5123: np.uint16, 5125: np.uint32}[a['componentType']]; q = base + v.get('byteOffset', 0) + a.get('byteOffset', 0); w = c * np.dtype(T).itemsize
    return np.lib.stride_tricks.as_strided(np.frombuffer(b, np.uint8, offset=q), (a['count'], w), (v.get('byteStride', w), 1)).copy().view(T).reshape(-1, c)
def image(i):
    v = g['bufferViews'][g['images'][i]['bufferView']]; q = base + v.get('byteOffset', 0); return Image.open(io.BytesIO(b[q:q + v['byteLength']])).convert('RGB')
p = g['meshes'][0]['primitives'][0]
P, N, U = [acc(p['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')]; T = acc(p['indices']).reshape(-1, 3).astype(int)
TURN = np.array([-1, 1, -1], F); P, N = P * TURN, N * TURN    # the game's figure faces -z
m = np.fromfile((past if step == 'cut' else out) / 'athlete.mesh', F); k = int(m[0]); V = m[1:1 + 8 * k].reshape(-1, 8); I = m[1 + 8 * k:].astype(int).reshape(-1, 3)
def draw(args):
    """Interpolates vertex attributes over every texel a triangle touches."""
    uv, A, tri = args; w = A.shape[1]; img = np.zeros((SIZE, SIZE, w), F); hit = np.zeros((SIZE, SIZE), bool); q = uv * SIZE - .5
    for t in tri:
        a, b_, c = q[t]; x0, y0 = np.ceil(np.minimum(np.minimum(a, b_), c) - .6).astype(int); x1, y1 = np.floor(np.maximum(np.maximum(a, b_), c) + .6).astype(int)
        d = (b_[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b_[1] - a[1])
        if abs(d) < 1e-9 or x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; v = ((b_[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b_[1] - a[1])) / d
        e = .6 / max(1., np.sqrt(abs(d))); s = (u >= -e) & (v >= -e) & (u + v <= 1 + e) & (X >= 0) & (Y >= 0) & (X < SIZE) & (Y < SIZE)
        if s.any(): u, v = u[s, None], v[s, None]; img[Y[s], X[s]] = A[t[0]] * (1 - u - v) + A[t[1]] * u + A[t[2]] * v; hit[Y[s], X[s]] = True
    return img, hit
def together(pool, uv, A, tri):
    img = np.zeros((SIZE, SIZE, A.shape[1]), F); hit = np.zeros((SIZE, SIZE), bool)
    for a, h in pool.imap(draw, [(uv, A, x) for x in np.array_split(tri, 6)]): img[h] = a[h]; hit |= h
    return img, hit
if __name__ == '__main__':
    if step == 'cut':
        a, c, e = (V[I[:, i], :3] for i in range(3)); w = [(i / 8, j / 8) for i in range(9) for j in range(9 - i)]
        d, _ = cKDTree(np.concatenate([a + (c - a) * i + (e - a) * j for i, j in w])).query(P, workers=6); keep = (d[T] < .008).all(1); t = T[keep]; ids, inv = np.unique(t, return_inverse=True)
        v = np.concatenate([P, N, U], 1)[ids].astype(F); np.concatenate([[len(v)], v.ravel(), inv.astype(F).ravel()]).astype(F).tofile(Path(sys.argv[5]) / 'athlete.raw')
        print('body', len(v), 'v', len(t), 'tris'); sys.exit()
    o = np.fromfile(past / 'athlete.mesh', F); q = o[1:1 + 8 * int(o[0])].reshape(-1, 8)[:, :3]; w = np.fromfile(past / 'athlete.skin', F).reshape(-1, 8)
    d, i = cKDTree(q).query(V[:, :3], k=4); k4 = 1 / (d + 1e-4); k4 /= k4.sum(1, keepdims=True); dense = np.zeros((len(V), 24), F); r = np.arange(len(V))
    for a in range(4):
        for j in range(4): np.add.at(dense, (r, w[i[:, a], j].astype(int)), w[i[:, a], 4 + j] * k4[:, a])
    top = np.argsort(-dense, 1)[:, :4]; tw = np.take_along_axis(dense, top, 1); np.concatenate([top.astype(F), tw / tw.sum(1, keepdims=True)], 1).astype(F).tofile(out / 'athlete.skin'); print('weights from', d.max().round(4), 'm at most')
    # Tangents of the light mesh, exactly as the shader derives them from the UVs.
    e1, e2 = V[I[:, 1], :3] - V[I[:, 0], :3], V[I[:, 2], :3] - V[I[:, 0], :3]; a, c = V[I[:, 1], 6:] - V[I[:, 0], 6:], V[I[:, 2], 6:] - V[I[:, 0], 6:]
    det = a[:, 0] * c[:, 1] - c[:, 0] * a[:, 1]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
    tu, tv = (e1 * c[:, 1:] - e2 * a[:, 1:]) / det, (e2 * a[:, :1] - e1 * c[:, :1]) / det
    tu /= np.linalg.norm(tu, axis=1, keepdims=True) + 1e-9; tv /= np.linalg.norm(tv, axis=1, keepdims=True) + 1e-9
    corner = I.ravel(); flat = np.arange(len(corner)).reshape(-1, 3); A = np.concatenate([V[corner, 3:6], np.repeat(tu, 3, 0), np.repeat(tv, 3, 0)], 1)
    with Pool(6) as pool:
        low, h0 = together(pool, V[corner, 6:], A, flat); high, h1 = together(pool, U, N.astype(F), T)
    unit = lambda x: x / (np.linalg.norm(x, axis=-1, keepdims=True) + 1e-9)
    H, L = unit(high), unit(low[..., :3]); z = np.maximum((H * L).sum(-1), .35); bx, by = (H * unit(low[..., 3:6])).sum(-1) / z, -(H * unit(low[..., 6:])).sum(-1) / z
    ok = h0 & h1 & ((H * L).sum(-1) > .1); bx, by = np.where(ok, bx, 0), np.where(ok, by, 0); print('covered', ok.mean(), 'mean slope', np.abs(bx[ok]).mean())
    color = np.asarray(image(1).resize((SIZE, SIZE), Image.LANCZOS)); mr = np.asarray(image(2).resize((SIZE, SIZE), Image.LANCZOS)); old = np.asarray(Image.open(past / 'uniform2-b.avif').resize((SIZE, SIZE), Image.BICUBIC))
    code = lambda x: (np.clip(x, -1, 1) * 127 + 128).astype(np.uint8)
    # Fold direction also shades the recesses: height from the slope is not needed.
    Image.fromarray(np.dstack([color, np.full((SIZE, SIZE), 255, np.uint8)])).save(out / 'uniform3-a.avif', quality=84, subsampling='4:4:4', speed=6)
    Image.fromarray(np.dstack([code(bx), code(by), mr[..., 1], old[..., 3]])).save(out / 'uniform3-b.avif', quality=86, subsampling='4:4:4', speed=6)
