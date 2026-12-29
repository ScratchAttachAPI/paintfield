"""Lays photographed boards out as eight strips, so that every modelled board in
the game wears one whole real board: python planks.py <downloads/tex> <public/assets>
Each strip is two metres of wood made of two boards of the source photographs."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
src, out = Path(sys.argv[1]), Path(sys.argv[2]); N = 2048
def load(d, turn):
    im = {k: np.asarray(Image.open(src / d / f).convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255
          for k, f in dict(c='Diffuse.jpg', n='nor_gl.jpg', m='arm.jpg', h='Displacement.jpg').items()}
    if turn:
        im = {k: np.rot90(v).copy() for k, v in im.items()}; n = im['n']; x, y = n[..., 0].copy(), n[..., 1].copy(); n[..., 0], n[..., 1] = 1 - y, x
    return im
grey, brown = load('wood_planks_grey', True), load('brown_planks_09', False)
# Edges of the boards inside each photograph, leaving the dark seams out.
G = [(grey, 1 - (i + 1) / 5 + .008, 1 - i / 5 - .008) for i in range(5)]
B = [(brown, a + .010, b - .010) for a, b in ((.068, .208), (.215, .335), (.345, .482), (.492, .635), (.645, .79), (.80, .915))]
pairs = [(G[0], G[3]), (B[0], B[3]), (G[1], G[4]), (G[2], G[0]), (B[4], B[2]), (G[4], G[2]), (B[5], B[1]), (G[3], G[1])]
H = N // 8; A = np.zeros((N, N, 4), np.float32); R = np.zeros((N, N, 4), np.float32)
def strip(p):
    im, a, b = p; cut = lambda x: np.dstack([np.asarray(Image.fromarray(x[int(a * N):int(b * N), :, i]).resize((N // 2 + 96, H), Image.LANCZOS)) for i in range(3)])
    c, n, m, h = (cut(im[k]) for k in 'cnmh'); lin = np.clip(c, 0, 1) ** 2.2; g = lin.mean(2, keepdims=True)
    # Bring both sources to the same weathered grey-brown and similar exposure.
    if im is brown: lin = (g * .62 + lin * .38) * (.95, .97, 1.0)
    else: lin = (g * .45 + lin * .55) * (1.16, 1.03, .90)
    lin *= .155 / lin.mean(); height = h[..., :1]; lo, hi = np.percentile(height, [1, 99])
    return np.dstack([lin, np.clip((height - lo) / (hi - lo + 1e-6), 0, 1), n[..., :2], m[..., 1], m[..., 0]])
for i, pair in enumerate(pairs):
    a, b = map(strip, pair); w = np.linspace(0, 1, 96)[None, :, None]; half = N // 2
    row = np.zeros((H, N, 8), np.float32); row[:, :half], row[:, half:] = a[:, 96:], b[:, 96:]
    row[:, half - 96:half] = a[:, half:] * (1 - w) + b[:, :96] * w; row[:, -96:] = b[:, half:] * (1 - w) + a[:, :96] * w
    A[i * H:(i + 1) * H] = row[..., :4]; R[i * H:(i + 1) * H] = row[..., 4:]
A[..., :3] = np.clip(A[..., :3], 0, 1) ** (1 / 2.2); u8 = lambda x: (np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)
Image.fromarray(u8(A)).save(out / 'boards-a.avif', quality=80, subsampling='4:4:4', speed=6)
Image.fromarray(u8(R)).save(out / 'boards-b.avif', quality=82, subsampling='4:4:4', speed=6)
