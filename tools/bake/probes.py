"""Indirect light: a grid of first-order SH probes with one sun bounce and an HDR sky.
Usage: python probes.py arena.json low.npy output.bin"""
import sys, json
from concurrent.futures import ProcessPoolExecutor
import numpy as np
N = (33, 6, 45); ORG = np.array([-16., .2, -22.]); STEP = np.array([1., .8, 1.])
SUN = np.array([.61, .69, -.83]); SUN /= np.linalg.norm(SUN)
SUNE = np.array([6.1, 5.05, 3.95]); OFF = .5355 - np.arctan2(SUN[0], -SUN[2]) / 2 / np.pi
A = json.load(open(sys.argv[1])); sky = np.load(sys.argv[2]).clip(0, 24)
C = np.array([b['p'] for b in A['boxes']]); H = np.array([b['half'] for b in A['boxes']])
ALB = {2: (.150, .134, .112), 3: (.095, .082, .066), 5: (.16, .16, .11), 6: (.17, .155, .13)}
BA = np.array([ALB.get(b['material'], (.18, .15, .12)) for b in A['boxes']]); T = np.array(A['trees'])
GROUND = np.array([.100, .090, .074]); LEAF = np.array([.035, .05, .018])
def skyrad(d):
    u = (OFF + np.arctan2(d[:, 0], -d[:, 2]) / 2 / np.pi) % 1; v = .5 - np.arcsin(d[:, 1].clip(-1, 1)) / np.pi
    return sky[(v * sky.shape[0]).astype(int).clip(0, sky.shape[0] - 1), (u * sky.shape[1]).astype(int) % sky.shape[1]]
def hit(o, d):
    inv = 1 / np.where(np.abs(d) < 1e-6, 1e-6, d)
    t0 = (C[None] - H[None] - o[:, None]) * inv[:, None]; t1 = (C[None] + H[None] - o[:, None]) * inv[:, None]
    lo = np.minimum(t0, t1); near = lo.max(2); far = np.maximum(t0, t1).min(2)
    t = np.where((near < far) & (near > 1e-3), near, 1e9); i = t.argmin(1); r = np.arange(len(o))
    ax = lo[r, i].argmax(1); n = np.zeros_like(d); n[r, ax] = -np.sign(d[r, ax]); return t[r, i], i, n
def canopy(o, d, tmax):
    s = 1 / T[:, [3, 4, 3]]; oc = (o[:, None] - T[None, :, :3]) * s; dd = d[:, None] * s
    a = (dd ** 2).sum(2); b = (oc * dd).sum(2); c = (oc ** 2).sum(2) - 1; q = b * b - a * c
    r = np.sqrt(q.clip(0)); path = ((-b + r) / a).clip(0, tmax[:, None]) - ((-b - r) / a).clip(0, tmax[:, None])
    return np.exp(-.30 * (path * (q > 0)).sum(1))
def slab(ix):
    rng = np.random.default_rng(ix); n = 320; i = (np.arange(n) + .5) / n; ph = i * n * 2.399963
    out = np.zeros((N[1], N[2], 12)); bad = np.zeros((N[1], N[2]), bool)
    for iy in range(N[1]):
        for iz in range(N[2]):
            p = ORG + STEP * [ix, iy, iz]
            if (np.abs(p - C) < H + .02).all(1).any(): bad[iy, iz] = True; continue
            y = 1 - 2 * i; w = np.sqrt(1 - y * y); d = np.stack([w * np.cos(ph + ix * iz), y, w * np.sin(ph + ix * iz)], 1)
            o = np.repeat(p[None], n, 0); t, k, nn = hit(o, d)
            tg = np.where(d[:, 1] < -1e-4, p[1] / np.maximum(-d[:, 1], 1e-4), 1e9); g = tg < t; t = np.minimum(t, tg)
            nn[g] = (0, 1, 0); alb = np.where(g[:, None], GROUND, BA[k]); m = t < 200
            tr = canopy(o, d, t.clip(0, 80))[:, None]; L = skyrad(d) * tr + LEAF * 2.2 * (1 - tr)
            if m.any():
                q = o[m] + d[m] * t[m, None] + nn[m] * .02; s = np.repeat(SUN[None], len(q), 0)
                st, _, _ = hit(q, s); vis = (st > 1e8) * canopy(q, s, np.full(len(q), 80.))
                direct = SUNE * (vis * (nn[m] @ SUN).clip(0))[:, None]; amb = np.array([.20, .22, .24]) * (.55 + .45 * nn[m, 1:2])
                L[m] = alb[m] * (direct + amb) * tr[m] + LEAF * 1.5 * (1 - tr[m])
            c0 = L.mean(0); c1 = 2 * (L[:, :, None] * d[:, None]).mean(0)
            out[iy, iz] = np.concatenate([c0[:, None], c1], 1).ravel()
    return out, bad
if __name__ == '__main__':
    with ProcessPoolExecutor(7) as ex: R = list(ex.map(slab, range(N[0])))
    v = np.stack([r[0] for r in R]); bad = np.stack([r[1] for r in R])  # x,y,z
    print('inside solids', bad.sum(), 'of', bad.size)
    while bad.any():
        s = np.zeros_like(v); c = np.zeros(bad.shape)
        for ax in range(3):
            for k in (-1, 1):
                a = np.roll(v * ~bad[..., None], k, ax); b = np.roll(~bad, k, ax).astype(float); s += a * b[..., None]; c += b
        f = bad & (c > 0); v[f] = s[f] / c[f][:, None]; bad = bad & ~f
    w = np.pad(v, ((1, 1), (0, 0), (1, 1), (0, 0)), 'edge')
    v = .5 * v + .125 * (w[:-2, :, 1:-1] + w[2:, :, 1:-1] + w[1:-1, :, :-2] + w[1:-1, :, 2:])
    v.transpose(3, 2, 1, 0).reshape(3, 4, N[2], N[1], N[0]).transpose(0, 2, 3, 4, 1).astype(np.float16).tofile(sys.argv[3])
    c = v[..., [0, 4, 8]]; print('mean irradiance', c.mean((0, 1, 2)).round(3), 'min', c.min().round(3), 'max', c.max().round(3))
