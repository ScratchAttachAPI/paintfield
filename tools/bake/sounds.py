"""Cuts the field recordings into the game's sound set.

Every recording is CC0 from bigsoundbank.com (see CREDITS.md). The one-shots
are levelled, trimmed and packed into a single file with a table of positions;
the two ambience beds are crossfaded so that they loop without a seam.
Usage: python sounds.py <folder with NNNN.ogg> <public/assets>
Needs numpy, scipy and ffmpeg.
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfiltfilt, find_peaks

SR = 48000
raw, out = Path(sys.argv[1]), Path(sys.argv[2])
cache = {}


def load(i, ch=1):
    if (i, ch) not in cache:
        b = subprocess.run(['ffmpeg', '-v', 'error', '-i', raw / f'{i}.ogg', '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        cache[i, ch] = np.frombuffer(b, np.float32).reshape(-1, ch).astype(np.float64)
    return cache[i, ch]


def band(x, low=None, high=None):
    if low: x = sosfiltfilt(butter(2, low, 'high', fs=SR, output='sos'), x, axis=0)
    if high: x = sosfiltfilt(butter(2, high, 'low', fs=SR, output='sos'), x, axis=0)
    return x


def tame(x, low, high, share):
    """Lowers a resonance that would hum when shots follow each other quickly."""
    return x - share * sosfiltfilt(butter(2, (low, high), 'band', fs=SR, output='sos'), x)


def cut(i, start, seconds, low=40, high=None, attack=.002, release=.04, decay=0, level=-14):
    x = band(load(i)[:, 0], low, high)
    a = max(0, int(start * SR)); x = x[a:a + int(seconds * SR)].copy(); t = np.arange(len(x)) / SR
    x *= np.clip(t / attack, 0, 1) * np.clip((t[-1] - t) / release, 0, 1)
    # Pushes the background noise of a recording under the sound itself.
    if decay: x *= np.exp(-decay * t)
    loud = np.sqrt(np.convolve(x ** 2, np.ones(1440) / 1440, 'same').max())
    x *= 10 ** (level / 20) / loud
    return x * min(1, .95 / abs(x).max())


def steps(i, count, before, after, low, gap, skip=0):
    """Finds single footsteps as peaks of the smoothed energy, evenly loud ones only."""
    x = band(load(i)[:, 0], 300); n = int(.09 * SR)
    e = np.sqrt(np.convolve(x ** 2, np.hanning(n) / n, 'same'))
    p, _ = find_peaks(e, distance=int(gap * SR), prominence=np.median(e) * .5)
    p = [k for k in p if k / SR > skip and k / SR + after < len(x) / SR and k / SR > before]
    mid = np.median(e[p]); p = sorted(sorted(p, key=lambda k: abs(np.log(e[k] / mid)))[:count])
    # A foot lands and settles: a quick rise, then a fall that hides the steady hiss.
    clips = []
    for k in p:
        c = cut(i, k / SR - before, before + after, low); t = np.arange(len(c)) / SR - before
        c *= np.where(t < 0, np.clip(1 + t / before, 0, 1) ** 1.5, np.exp(-t * 3.2 / after)); clips.append(c * .5)
    return clips


S = {
    'fire': [tame(cut('0528', t - .004, .112, 50, release=.03), 740, 940, .82) for t in (.225, .475, .67, 1.045, 1.23, 1.59, 1.855)],
    'far': [cut('0531', t - .006, .9, 180, release=.5, decay=2.4) for t in (14.335, 3.89, 1.435, 5.59, 13.185)],
    'wood': [cut('0529', t - .004, d, 60) for t, d in ((2.245, .17), (3.385, .42), (3.995, .6), (5.59, .17), (4.955, .2), (1.915, .16))],
    'metal': [cut('0530', t - .004, d, 60, release=d * .4) for t, d in ((1.99, .26), (3.375, .3), (5.06, 1.4), (8.345, 1.4), (12.14, 1.05))],
    'land': [cut('2452', .205, .5, 35, 5200, release=.2), cut('2454', .315, .55, 35, 3000, release=.25), cut('2456', .785, .6, 35, 3000, release=.3), cut('1837', .535, .4, 35, release=.15)],
    'grass': steps('1254', 10, .07, .26, 120, .45),
    'leaves': steps('2889', 10, .1, .36, 160, .7),
    'twig': [cut('1299', t - .004, .28, 150, release=.12, decay=6, level=-18) for t in (.25, 1.125, 2.77, 3.74)] + [cut('1301', t - .004, .25, 150, release=.12, decay=6, level=-18) for t in (2.17, 4.06, 7.095)],
    'cloth': [cut('1104', t, d, 150, attack=.03, release=.12, level=-20) for t, d in ((.34, .52), (1.39, .52), (2.56, .55), (3.52, .25), (4.55, .32), (5.07, .37), (5.87, .28), (6.38, .38))],
    'calm': [cut('2195', t, d, 180, 5000, attack=.12, release=.3, level=-20) for t, d in ((.15, 2.6), (3.9, 2.7), (7.6, 2.7), (11.45, 2.6), (15.1, 2.6))],
    'tired': [cut('1103', t, 1.38, 180, 6000, attack=.05, release=.12, level=-20) for t in (1.4, 2.8, 4.2, 7.0, 8.4)],
    'whistle': [cut('1017', 3.64, .42, 800, release=.06, level=-18), cut('1017', 11.25, 1.2, 800, release=.1, level=-18)],
    'rattle': [cut('0583', t, d, 350, attack=.02, release=.1, level=-20) for t, d in ((0, .86), (1.24, .88), (2.55, .95), (3.79, .92))],
    'latch': [cut('0656', t - .005, .35, 120, release=.1, level=-18) for t in (6.325, 10.995)],
    'click': [cut('0656', t - .005, .1, 200, release=.04, level=-18) for t in (.115, .32)],
    'hiss': [cut('1486', t, .3, 1500, attack=.004, release=.2, decay=9, level=-20) for t in (2, 5, 8)],
    'splat': [cut('1529', .06, .3, 200, release=.18, decay=7)] + [cut('2593', t - .006, .1, 150, release=.05) for t in (.135, .25, .5)],
    'robin': [cut(i, 0, len(load(i)) / SR, 900, attack=.02, release=.2, level=-20) for i in ('1667', '1668', '1669', '1671')],
    'blackbird': [cut('3503', .4, 3.1, 900, attack=.05, release=.4, level=-20)],
    'crow': [cut('3461', 0, .59, 350, attack=.01, release=.06, level=-20), cut('3463', 0, 2.7, 350, attack=.01, release=.2, level=-20)],
}


def write(name, x, rate):
    x = np.asarray(x, np.float32); ch = 1 if x.ndim == 1 else x.shape[1]
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libopus', '-b:a', rate, '-map_metadata', '-1', out / name], input=x.tobytes(), check=True)


table, parts, at = {}, [], 0
gap = np.zeros(int(.06 * SR))
for name, clips in S.items():
    table[name] = []
    for c in clips:
        table[name].append([round(at / SR, 4), round(len(c) / SR, 4)]); parts += [c, gap]; at += len(c) + len(gap)
write('sounds.ogg', np.concatenate(parts), '112k')
(out / 'sounds.json').write_text(json.dumps(table))


def loop(i, start, seconds, ch, low, level, fade=4):
    x = band(load(i, ch), low)[int(start * SR):int((start + seconds + fade) * SR)]; n = int(fade * SR); w = np.sqrt(np.linspace(0, 1, n))[:, None]
    y = x[:-n].copy(); y[:n] = y[:n] * w + x[-n:] * w[::-1]
    return np.clip(y * 10 ** (level / 20) / np.sqrt((y ** 2).mean()), -.98, .98)


write('forest.ogg', loop('2749', 12, 64, 2, 110, -23), '80k')
write('gusts.ogg', loop('0659', 28, 70, 1, 130, -23), '56k')
for k, v in table.items(): print(k, len(v), [d for _, d in v])
