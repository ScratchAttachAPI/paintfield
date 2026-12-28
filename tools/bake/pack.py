"""Packs Poly Haven sources into pairs of AVIF textures.
A = sRGB colour + height (or cut-out) in alpha; B = normal.xy, roughness, occlusion.
Uso: python pack.py <pasta dos downloads> <public/assets>"""
import sys, math, subprocess
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
src, out = Path(sys.argv[1]), Path(sys.argv[2])
big = dict(litter='forest_leaves_04', moss='forrest_ground_01', dirt='forest_ground_04', mud='brown_mud_leaves_01',
           planks='weathered_brown_planks', bark='pine_bark', concrete='concrete_moss', timber='rough_wood')
def grey(p, n): return np.asarray(Image.open(p).convert('L').resize((n, n), Image.LANCZOS))
def rgb(p, n): return np.asarray(Image.open(p).convert('RGB').resize((n, n), Image.LANCZOS))
def save(name, a, q):
    Image.fromarray(a.astype(np.uint8), 'RGBA').save(out / (name + '.avif'), quality=q, subsampling='4:4:4', speed=6)
def pair(name, c, alpha, nor, rough, ao):
    save(name + '-a', np.dstack([c, alpha]), 82)
    save(name + '-b', np.dstack([nor[..., 0], nor[..., 1], rough, ao]), 84)
def job(k):
    n = 1024
    full = np.full((n, n), 255)
    if k in big:
        d = src / 'tex' / big[k]; n = 2048
        arm = rgb(d / 'arm.jpg', n)
        h = grey(d / 'Displacement.jpg', n).astype(float)
        lo, hi = np.percentile(h, [.5, 99.5]); h = np.clip((h - lo) / (hi - lo), 0, 1) * 254 + 1
        pair(k, rgb(d / 'Diffuse.jpg', n), h, rgb(d / 'nor_gl.jpg', n), arm[..., 1], arm[..., 0])
    elif k in ('rock', 'branch', 'debris'):
        a = dict(rock='rock_moss_set_02', branch='dry_branches_medium_01', debris='bark_debris_01')[k]
        t = src / 'mod' / a / 'textures'
        c, nor = rgb(t / f'{a}_diff_1k.jpg', n), rgb(t / f'{a}_nor_gl_1k.jpg', n)
        if (t / f'{a}_arm_1k.jpg').exists():
            arm = rgb(t / f'{a}_arm_1k.jpg', n); r, ao = arm[..., 1], arm[..., 0]
        else: r, ao = grey(t / f'{a}_rough_1k.jpg', n), full
        pair(k, c, full, nor, r, ao)
    elif k == 'uniform2':
        orm = rgb(out / 'uniform-orm.webp', n)
        pair(k, rgb(out / 'uniform.webp', n), full, rgb(out / 'uniform-normal.webp', n), orm[..., 1], orm[..., 0])
    elif k == 'sky':
        raw = (src / 'sky/sky.hdr').read_bytes()
        end = raw.index(b'\n\n') + 2; eol = raw.index(b'\n', end)
        t = raw[end:eol].split(); h, w = int(t[1]), int(t[3]); p = eol + 1
        rows = np.zeros((h, 4, w), np.uint8)
        for y in range(h):
            assert raw[p] == 2 and raw[p + 1] == 2; p += 4
            for c in range(4):
                x = 0
                while x < w:
                    m = raw[p]
                    if m > 128: rows[y, c, x:x + m - 128] = raw[p + 1]; x += m - 128; p += 2
                    else: rows[y, c, x:x + m] = np.frombuffer(raw, np.uint8, m, p + 1); x += m; p += 1 + m
        e = rows[:, 3].astype(int) - 136
        hdr = (rows[:, :3].transpose(0, 2, 1) + .5) * np.ldexp(1., e)[..., None]
        np.save(src / 'sky/low.npy', hdr.reshape(h // 16, 16, w // 16, 16, 3).mean((1, 3)))
        peak = hdr.max(2); y, x = np.unravel_index(peak.argmax(), peak.shape)
        print('sky', w, h, 'mean', hdr.mean((0, 1)).round(3), 'peak', peak.max().round(1), 'sun u,v', (x + .5) / w, (y + .5) / h,
              'elevation', round(90 - 180 * (y + .5) / h, 1), 'p50/p99', np.percentile(peak, [50, 99]).round(3))
        # smooth per-block gain with a local maximum; 16 stops in alpha
        b = 16; m = peak.reshape(h // b, b, w // b, b).max((1, 3))
        m = np.maximum.reduce([np.roll(np.pad(m, ((1, 1), (0, 0)), 'edge'), (i, j), (0, 1))[1:-1] for i in (-1, 0, 1) for j in (-1, 0, 1)])
        g = np.asarray(Image.fromarray(np.log2(np.maximum(m, 2 ** -6)).astype(np.float32)).resize((w, h), Image.BILINEAR))
        a = np.ceil(np.clip((g + 6) / 16, 1 / 255, 1) * 255)
        c = np.clip(hdr / np.exp2(a / 255 * 16 - 6)[..., None], 0, 1) ** (1 / 2.2)
        save('sky-hdr', np.dstack([c * 255 + .5, a]), 80)
    return k
if __name__ == '__main__':
    out.mkdir(exist_ok=True)
    with ProcessPoolExecutor(6) as ex:
        for k in ex.map(job, ['sky', *big, 'rock', 'branch', 'debris', 'uniform2']): print(k, end=' ', flush=True)
    print()
