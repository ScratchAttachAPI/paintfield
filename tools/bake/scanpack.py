"""Packs the scanned props, plants, cloth and tree wood into AVIF pairs.
A = sRGB colour + height or cut-out; B = normal.xy, roughness, occlusion.
Usage: python scanpack.py <downloads> <raw folder from trees.py> <public/assets>"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
src, raw, out = map(Path, sys.argv[1:4])
small = dict(stump='tree_stump_01', log='dead_tree_trunk_02', roots='pine_roots:a', tyre='old_tyre', barrel='barrel_03', drum='Barrel_02',
             shrub='shrub_02', nettle='nettle_plant', weed='weed_plant_02', turf='grass_bermuda_01', limb='fir_tree_01:bark')
big = {'trunk0': 'fir_tree_01:trunk_a', 'trunk1': 'fir_tree_01:trunk_b'}
cloth = dict(twill='denim_fabric_04', leather='fabric_leather_02', webbing='hessian_380')
def load(p, n, mode='RGB'): return np.asarray(Image.open(p).convert(mode).resize((n, n), Image.LANCZOS))
def save(name, a, q): Image.fromarray(a.astype(np.uint8)).save(out / (name + '.avif'), quality=q, subsampling='4:4:4', speed=6)
def spread(c, m):
    """Extends colour under the transparent area, or the mipmaps grow a dark fringe."""
    n = len(c); lo, w = c * (m > .5), (m > .5).astype(np.float32); acc, tot = lo.copy(), w.copy()
    for s in (2, 4, 8, 16, 32, 64, 128, 256):
        f = lambda x: np.asarray(Image.fromarray(x).resize((n // s,) * 2, Image.BOX).resize((n,) * 2, Image.BILINEAR))
        W = f(w[..., 0])[..., None]; L = np.dstack([f(lo[..., i]) for i in range(3)]); ok = (tot[..., 0] < 1e-3) & (W[..., 0] > 1e-3); acc[ok] = (L / np.maximum(W, 1e-6))[ok]; tot[ok] = 1
    return np.where(m > .5, c, acc)
def job(k):
    if k == 'fir-twigs':
        a = np.asarray(Image.open(raw / 'fir-twigs.png')).astype(np.float32); c, m = a[..., :3].copy(), a[..., 3:] / 255
        save(k, np.dstack([spread(c, m), a[..., 3]]), 86); return k
    if k in cloth:
        d = src / 'tex' / cloth[k]; n = 1024; h = load(d / 'Displacement.jpg', n, 'L').astype(float); lo, hi = np.percentile(h, [1, 99]); h = np.clip((h - lo) / (hi - lo + 1e-6), 0, 1) * 255
        nor, arm = load(d / 'nor_gl.jpg', n), load(d / 'arm.jpg', n); c = np.full((n, n, 3), 128)     # the game tints cloth itself
        save(k + '-a', np.dstack([c, h]), 74); save(k + '-b', np.dstack([nor[..., :2], arm[..., 1], arm[..., 0]]), 76); return k
    n = 2048 if k in big else 1024; a, _, part = (big.get(k) or small[k]).partition(':'); t = src / 'mod' / a / 'textures'; stem = a + ('_' + part if part else '')
    c, nor, arm = [load(t / f'{stem}_{s}_2k.jpg', n) for s in ('diff', 'nor_gl', 'arm')]
    if k in ('nettle', 'weed', 'turf'):         # leaves photographed on black
        m = np.clip((c.max(2).astype(np.float32) - 16) / 22, 0, 1); save(k + '-a', np.dstack([spread(c.astype(np.float32), m[..., None]), m * 255]), 84)
        save(k + '-b', np.dstack([nor[..., :2], arm[..., 1], arm[..., 0]]), 75); return k
    save(k + '-a', np.dstack([c, np.full((n, n), 255)]), 80); save(k + '-b', np.dstack([nor[..., :2], arm[..., 1], arm[..., 0]]), 75); return k
if __name__ == '__main__':
    with ProcessPoolExecutor(6) as ex: print(*ex.map(job, [*small, *big, *cloth, 'fir-twigs']))
