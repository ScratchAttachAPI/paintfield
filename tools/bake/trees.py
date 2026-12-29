"""Rebuilds the scanned Poly Haven firs with twig cards that a game can draw.

The scans model every needle (up to four million triangles per tree), but each
tree only repeats seven twigs. This script finds every twig, renders each of the
seven once into an atlas, and puts a curved card where every twig used to be.

Usage: python trees.py <downloads/mod> <raw folder> <public/assets>
Trunks and branches are written raw; run scans.mjs afterwards to simplify them.
Needs numpy, scipy and Pillow.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
src, raw, out = map(Path, sys.argv[1:4]); raw.mkdir(parents=True, exist_ok=True)
F = np.float32; SIZE = 1024; SS = 4

def gltf(name):
    g = json.load(open(src / name / f'{name}.gltf')); B = [np.memmap(src / name / b['uri'], np.uint8, 'r') for b in g['buffers']]
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        T = {5126: F, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); w = n * np.dtype(T).itemsize
        r = np.array(B[v['buffer']][o:o + a['count'] * w]).view(T); return r.reshape(-1, n) if n > 1 else r
    for n in g['nodes']:
        for p in g['meshes'][n['mesh']]['primitives']:
            A = p['attributes']; P = acc(A['POSITION'])
            uv = acc(A['TEXCOORD_0']) if 'TEXCOORD_0' in A else np.zeros((len(P), 2), F)
            yield n['name'], g['materials'][p['material']]['name'], P, acc(A['NORMAL']), uv, acc(p['indices']).astype(np.int64)

def twigs(P, U, I):
    """Splits the needle soup into twigs: some stems followed by their needles."""
    t = I.reshape(-1, 3); n = len(P)
    c, l = connected_components(coo_matrix((np.ones(len(t) * 2, bool), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (n, n)), False)
    first = np.sort(np.unique(l, return_index=True)[1]); tc = np.bincount(l[t[:, 0]], minlength=c)[l[first]]
    needle = np.bincount(tc).argmax(); first = np.r_[first, n]; s = np.where(tc != needle)[0]; cur = []
    tris = np.argsort(l[t[:, 0]], kind='stable'); at = np.r_[0, np.cumsum(np.bincount(l[t[:, 0]], minlength=c))]
    for a, b in zip(s, np.r_[s[1:], len(tc)]):
        cur.append(a)
        if b - a > 1:
            stems = sum(int(tc[k]) for k in cur); lo, hi = first[cur[0]], first[b]
            yield (len(cur), stems), lo, first[cur[-1] + 1], hi, (tris, at, l[first[cur[0]:b]])
            cur = []

def fit(A, B):
    """Affine map taking prototype points A to instance points B."""
    a = A.mean(0); b = B.mean(0); M = np.linalg.lstsq(A - a, B - b, rcond=None)[0]
    return M, b - a @ M, float(np.sqrt((((A - a) @ M + b - B) ** 2).sum(1).mean()))

def raster(P, U, T, tex, w, h):
    """Orthographic z-buffer render; returns colour, coverage and depth."""
    col = np.zeros((h, w, 3), F); z = np.full((h, w), -9., F); H, W = tex.shape[:2]
    for a, b, c in T:
        p = P[[a, b, c]]; x0, y0 = np.floor(p[:, :2].min(0)).astype(int); x1, y1 = np.ceil(p[:, :2].max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w), min(y1, h)
        d = (p[1, 0] - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[2, 0] - p[0, 0]) * (p[1, 1] - p[0, 1])
        if abs(d) < 1e-6 or x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        u = ((X - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[2, 0] - p[0, 0]) * (Y - p[0, 1])) / d
        v = ((p[1, 0] - p[0, 0]) * (Y - p[0, 1]) - (X - p[0, 0]) * (p[1, 1] - p[0, 1])) / d
        m = (u >= -.02) & (v >= -.02) & (u + v <= 1.02); depth = p[0, 2] + u * (p[1, 2] - p[0, 2]) + v * (p[2, 2] - p[0, 2])
        m &= depth > z[y0:y1, x0:x1]
        if not m.any(): continue
        q = U[a] + u[m, None] * (U[b] - U[a]) + v[m, None] * (U[c] - U[a])
        z[y0:y1, x0:x1][m] = depth[m]
        col[y0:y1, x0:x1][m] = tex[(q[:, 1] * H).astype(int) % H, (q[:, 0] * W).astype(int) % W]
    return col, z > -8, z

# Where each of the seven twigs sits in the atlas: x, y, width, height.
kinds, atlas = {}, np.zeros((SIZE, SIZE, 4), F)
def prototype(key, P, U, T, tex):
    base = P[: max(8, len(P) // 200)].mean(0); axis = P.mean(0) - base; axis /= np.linalg.norm(axis)
    e, V = np.linalg.eigh(np.cov((P - P.mean(0)).T)); nrm = V[:, 0] - axis * (V[:, 0] @ axis); nrm /= np.linalg.norm(nrm)
    side = np.cross(axis, nrm); R = np.stack([side, axis, nrm], 1); L = (P - base) @ R
    lo, hi = L.min(0) - .004, L.max(0) + .004; return dict(key=key, base=base, R=R, L=L, lo=lo, hi=hi, U=U, T=T, tex=tex, P=P)
def pack(protos):
    order = sorted(protos, key=lambda p: -(p['hi'] - p['lo'])[1]); scale = 1.
    area = lambda s: None
    for px in np.arange(900, 60, -6):          # largest pixel density that fits in shelves
        x = y = shelf = 0; ok = True; spots = []
        for p in order:
            w, h = np.ceil((p['hi'] - p['lo'])[:2] * px).astype(int) + 6
            if x + w > SIZE: x, y, shelf = 0, y + shelf, 0
            if w > SIZE or y + h > SIZE: ok = False; break
            spots.append((x, y, w, h)); x += w; shelf = max(shelf, h)
        if ok: break
    for p, s in zip(order, spots):
        x, y, w, h = s; q = p['L'].copy(); k = px * SS
        q[:, 0] = (q[:, 0] - p['lo'][0]) * k + 3 * SS; q[:, 1] = h * SS - 3 * SS - (q[:, 1] - p['lo'][1]) * k
        col, cov, z = raster(q, p['U'], p['T'], p['tex'], w * SS, h * SS)
        # Needles buried under others are darker, which the flat card would lose.
        span = p['hi'][2] - p['lo'][2]; shade = np.clip(.52 + .60 * (z - p['lo'][2]) / span, .4, 1.1)
        a = cov.reshape(h, SS, w, SS).mean((1, 3)); c = ((col ** 2.2) * (shade * cov)[..., None]).reshape(h, SS, w, SS, 3).mean((1, 3))
        c = (c / np.maximum(a, 1e-4)[..., None]) ** (1 / 2.2); p['px'] = px; p['spot'] = s
        atlas[y:y + h, x:x + w, :3] = c; atlas[y:y + h, x:x + w, 3] = a
        # Height of the foliage above the card plane, cell by cell.
        p['bend'] = lambda u, v, p=p: bend(p, u, v)
        print('twig', p['key'], 'size', (p['hi'] - p['lo']).round(3), 'px/m', px, s)
def bend(p, u, v):
    x = p['lo'][0] + u * (p['hi'] - p['lo'])[0]; y = p['lo'][1] + v * (p['hi'] - p['lo'])[1]
    r = .16 * (p['hi'] - p['lo'])[1]; w = np.exp(-((p['L'][:, 0] - x) ** 2 + (p['L'][:, 1] - y) ** 2) / r ** 2)
    return float((w * p['L'][:, 2]).sum() / (w.sum() + 1e-3))
def cards(p, M, t, cross, v0, idx, nx, ny):
    """Adds one twig: a bent card, and a second one across it when close."""
    s = p['spot']; ext = (p['hi'] - p['lo'])[:2] * p['px']
    for turn in ((0, 1) if cross else (0,)):
        n0 = len(v0); gx, gy = (nx, ny) if not turn else (1, ny)
        for j in range(gy + 1):
            for i in range(gx + 1):
                u, v = i / gx, j / gy; q = np.array([p['lo'][0] + u * (p['hi'] - p['lo'])[0], p['lo'][1] + v * (p['hi'] - p['lo'])[1], p['bends'][(round(u, 3), round(v, 3))]])
                if turn: q = np.array([0., q[1], .62 * (q[0])]) + (0, 0, p['bends'][(.5, round(v, 3))])
                w = (p['base'] + p['R'] @ q) @ M + t
                nn = p['R'] @ (np.array([1., 0, 0]) if turn else np.array([0, 0, 1.])) @ M; nn /= np.linalg.norm(nn) + 1e-9
                v0.append([*w, *nn, (s[0] + 3 + u * ext[0]) / SIZE, (s[1] + s[3] - 3 - v * ext[1]) / SIZE])
        for j in range(gy):
            for i in range(gx):
                a = n0 + j * (gx + 1) + i; idx += [a, a + 1, a + gx + 1, a + 1, a + gx + 2, a + gx + 1]
def write(path, v, i):
    v = np.asarray(v, F); np.concatenate([[len(v)], v.ravel(), np.asarray(i, F).ravel()]).astype(F).tofile(path)
    print(path.name, len(v), 'v', len(i) // 3, 'tris')

trees = {'fir_tree_01_a': 'tall0', 'fir_tree_01_b': 'tall1', 'fir_sapling_medium_a': 'young0', 'fir_sapling_medium_b': 'young1', 'fir_sapling_medium_c': 'young2'}
found = []
for name in ('fir_tree_01', 'fir_sapling_medium'):
    for node, mat, P, N, U, I in gltf(name):
        tree = trees.get(node.replace('_LOD0', ''))
        if not tree: continue
        if 'twig' not in mat:
            part = 'trunk' if 'trunk' in mat else 'dead' if 'dead' in mat else 'branch'
            write(raw / f'{tree}-{part}.raw', np.c_[P, N, U], I); continue
        for key, lo, stem, hi, (order, at, ids) in twigs(P, U, I):
            if key not in kinds:
                T = np.concatenate([I.reshape(-1, 3)[order[at[k]:at[k + 1]]] for k in ids]) - lo
                f = src / name / 'textures' / next(q.name for q in (src / name / 'textures').glob('*twig*diff*'))
                kinds[key] = prototype(key, P[lo:hi].astype(float), U[lo:hi], T, np.asarray(Image.open(f).convert('RGB'), F) / 255); kinds[key]['stem'] = stem - lo
            found.append((tree, key, P[lo:stem].astype(float)))
pack(kinds.values())
for p in kinds.values(): p['bends'] = {(round(i / 4, 3), round(j / 6, 3)): bend(p, i / 4, j / 6) for i in range(5) for j in range(7)}
Image.fromarray((np.clip(atlas, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').save(raw / 'fir-twigs.png')
worst = []
for tree in trees.values():
    near, far = ([], []), ([], []); rng = np.random.default_rng(3)
    for t, key, B in found:
        if t != tree: continue
        p = kinds[key]; A = p['P'][:p['stem']]; m = min(len(A), len(B)); M, o, e = fit(A[:m], B[:m]) if len(A) == len(B) else (None, None, 9)
        if M is None: continue
        worst.append(e); big = p['stem'] > 60
        cards(p, M, o, True, *near, 2, 3 if big else 2); cards(p, M, o, False, *far, 1, 2 if big else 1)
    write(out / f'{tree}leaf.mesh', *near); write(out / f'{tree}leaf-far.mesh', *far)
print('fit error (m): median %.4f max %.4f' % (np.median(worst), np.max(worst)), 'twigs placed', len(worst), 'of', len(found))
