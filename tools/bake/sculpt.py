"""Sculpts the game's own equipment from signed distance fields.

Usage: python sculpt.py <output folder> [part ...]
Every part is a field in metres. The surface is extracted with surface nets,
pulled onto the exact zero set, and each vertex stores in its UV:
  u = ambient occlusion against the whole assembly, v = convex edge wear.
Writes raw .mesh files; run simplify.mjs afterwards for the detail levels.
"""
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np

F = np.float32
clip = lambda x, a=0., b=1.: np.minimum(np.maximum(x, a), b)
def smooth(x, a, b):
    t = clip((x - a) / (b - a)); return t * t * (3 - 2 * t)
def norm(*c): return np.sqrt(sum(a * a for a in c))
def union(*d):
    r = d[0]
    for x in d[1:]: r = np.minimum(r, x)
    return r
def smin(a, b, k):
    h = clip(k - np.abs(a - b), 0, 9) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def rot(p, ax, ay=0., az=0.):
    x, y, z = p
    for ang, k in ((ax, 0), (ay, 1), (az, 2)):
        if not ang: continue
        c, s = F(np.cos(ang)), F(np.sin(ang))
        if k == 0: y, z = c * y + s * z, c * z - s * y
        elif k == 1: z, x = c * z + s * x, c * x - s * z
        else: x, y = c * x + s * y, c * y - s * x
    return x, y, z
def at(p, c, *r):
    q = tuple(a - F(b) for a, b in zip(p, c)); return rot(q, *r) if r else q
def box(p, c, h, r=.002, *turn):
    q = [np.abs(a) - F(b - r) for a, b in zip(at(p, c, *turn), h)]
    return norm(*[np.maximum(a, 0) for a in q]) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - F(r)
def rect(u, v, hu, hv, r):
    a, b = np.abs(u) - F(hu - r), np.abs(v) - F(hv - r)
    return norm(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - F(r)
def cone(p, a, b, ra, rb=None):
    a, b = np.array(a, F), np.array(b, F); rb = ra if rb is None else rb
    d = b - a; q = at(p, a); t = clip(sum(x * y for x, y in zip(q, d)) / F(d @ d))
    return norm(*[x - t * y for x, y in zip(q, d)]) - (F(ra) + F(rb - ra) * t)
def chain(p, pts, k=.004):
    r = None
    for (a, ra), (b, rb) in zip(pts, pts[1:]):
        d = cone(p, a, b, ra, rb); r = d if r is None else smin(r, d, k)
    return r
def cyl(p, a, b, r, e=.001):
    a, b = np.array(a, F), np.array(b, F); l = float(np.linalg.norm(b - a)); d = (b - a) / F(l)
    q = at(p, (a + b) / 2); t = sum(x * y for x, y in zip(q, d))
    rad = norm(*[x - t * y for x, y in zip(q, d)])
    u, v = rad - F(r - e), np.abs(t) - F(l / 2 - e)
    return norm(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - F(e)
def egg(p, c, r, n=2., *turn):
    q = [np.abs(a) / F(b) + F(1e-6) for a, b in zip(at(p, c, *turn), r)]
    k = sum(a ** F(n) for a in q) ** F(1 / n)
    g = norm(*[(a / k) ** F(n - 1) / F(b) for a, b in zip(q, r)])
    return (k - 1) / np.maximum(g, F(1 / max(r) * .5))
def folds(p, seed, scale, n=7):
    r = np.random.default_rng(seed); s = 0
    for i in range(n):
        d = r.normal(size=3); d /= np.linalg.norm(d); f = scale * r.uniform(.6, 1.7)
        s = s + np.sin(sum(a * F(b * f) for a, b in zip(p, d)) + F(r.uniform(0, 6)) + (np.sin(s * 2) if i else 0))
    return s / n
flip = lambda p: (-p[0], p[1], p[2])
sides = lambda p: (np.abs(p[0]), p[1], p[2])

# --- marker ---------------------------------------------------------------
def barrel(p):
    x, y, z = p; r = norm(x, y); a = np.arctan2(y, x)
    out = np.interp(z, [-.49, -.484, -.40, -.312, -.306, -.205, -.2, -.15], [.0118, .0132, .0128, .0128, .0148, .0148, .0162, .0162]).astype(F)
    for i in range(7): out = out - F(.0013) * np.exp(-((z + .29 - i * .0095) / F(.0017)) ** 2)
    d = np.maximum(r - out, np.maximum(-.488 - z, z + .15))
    d = smax(d, -np.maximum(r - .0092, z + .39), .0012)
    row = np.round((z + .472) / .0125); w = clip(row, 0, 6)
    twist = a + w * F(.42); near = (np.mod(twist, F(np.pi / 2)) - F(np.pi / 4)) * r
    return smax(d, -np.maximum(norm(near, z + .472 - w * F(.0125)) - .0031, .006 - r), .001)
def metal(p):
    x, y, z = p; q = sides(p)
    d = box(p, (0, 0, -.035), (.0225, .0268, .125), .004)
    d = smax(d, (np.abs(x) + np.abs(y)) * F(.7071) - .0288, .003)
    d = smax(d, -cone(q, (.0325, -.002, -.128), (.0325, .004, .02), .0135, .0125), .0022)
    d = smin(d, box(p, (0, .0285, -.035), (.0088, .0052, .112), .0012), .002)
    s = np.round((z + .035) / .0102); slot = np.maximum(np.abs(z + .035 - s * F(.0102)) - .0027, .0305 - y)
    d = smax(d, -np.maximum(slot, .026 - np.abs(z + .042)), .0008)
    for i in range(4):
        d = smax(d, -box(q, (.0245, .0132, -.098 + i * .021), (.0062, .0028, .0068), .0022, .32), .001)
    d = smin(d, box(p, (0, -.030, -.127), (.0142, .016, .020), .004), .004)
    d = smin(d, box(p, (0, -.0305, .006), (.0122, .009, .058), .003), .003)
    d = union(d, cyl(p, (0, 0, -.172), (0, 0, -.155), .0198, .002), cyl(p, (0, 0, .088), (0, 0, .101), .0212, .002))
    d = smax(d, -(norm(norm(x, y) - F(.0212), z - .0945) - .0013), .0005)
    d = union(d, np.maximum(np.abs(rect(y + .056, z + .036, .020, .024, .013)) - .0024, np.abs(x) - .0058))
    d = union(d, box(q, (.0218, -.0075, -.046), (.0028, .0098, .030), .0018))
    neck = union(cyl(p, (0, .03, -.042), (0, .092, -.042), .0172, .001), cyl(p, (0, .056, -.042), (0, .074, -.042), .0215, .002), box(p, (.021, .065, -.042), (.007, .0085, .007), .002))
    d = smin(d, smax(neck, -box(p, (.022, .065, -.042), (.012, .012, .0012), .0004), .0008), .0015)
    d = union(d, box(p, (0, -.153, .062), (.0118, .009, .034), .003), cyl(p, (0, -.153, .09), (0, -.153, .112), .0165, .002))
    return union(d, barrel(p))
def rubber(p):
    x, y, z = p; q = at(p, (0, -.085, .039), .312)
    g = rect(q[0], q[2], .0158, .0235, .0125)
    g = smax(g + .0016 * smooth(np.abs(q[0]), .010, .013) * smooth(-rect(q[1] + .006, q[2], .046, .0135, .004), 0, .0015), np.abs(q[1]) - .068, .006)
    g = smin(g, box(q, (0, -.062, 0), (.0172, .007, .0255), .005), .006)
    for i in range(4): g = smax(g, -cone(q, (-.03, .036 - i * .023, -.0345), (.03, .036 - i * .023, -.0345), .0135), .005)
    r = norm(x, z + .126); ring = .0172 + .0011 * np.cos((y + .05) * F(2 * np.pi / .0118)) + .004 * smooth(-y, .143, .152)
    f = smax(r - ring, np.abs(y + .099) - .058, .003)
    tank = cone(p, (0, -.155, .172), (0, -.158, .30), .0495, .0495)
    for zz in (.165, .235, .305): tank = tank - F(.0016) * smooth(np.abs(z - zz), .009, .006)
    tank = smin(tank, cone(p, (0, -.153, .12), (0, -.154, .15), .019, .03), .02)
    hose = chain(p, [((.010, -.158, .045), .0034), ((.015, -.176, .0), .0034), ((.015, -.183, -.05), .0034), ((.010, -.178, -.095), .0034), ((.004, -.158, -.122), .0034)], .003)
    lid = at(p, (0, .1935, .004), .11); lr = norm(lid[0], lid[2]); a = np.arctan2(lid[0], lid[2])
    top = .0045 - 1.3 * lr * lr; cap = smax(lr - .0465, np.abs(lid[1]) - .006 - top, .002)
    seg = np.abs(np.mod(a, F(np.pi / 5)) - F(np.pi / 10)) * lr
    cap = smax(cap, -np.maximum(np.maximum(.0009 - np.abs(seg - lr * F(np.pi / 10)), 0) * 0 + (np.abs(lr * F(np.pi / 10) - seg) - .0008), np.maximum(lr - .039, .006 - lr)), .0006)
    cap = smax(cap, -(norm(lr - .0415, lid[1] - .0095) - .0016), .0008)
    return union(g, f, tank, hose, cap)
def steel(p):
    x, y, z = p; q = sides(p)
    d = np.maximum(norm(norm(x, y) - F(.0113), z + .487) - .0016, -1)
    for yy, zz in ((-.0075, -.069), (-.0075, -.023), (-.012, .062), (-.012, .078), (-.03, -.127)):
        xx = .0247 if zz < 0 and yy > -.01 else .0225 if zz > 0 else .0145
        s = cyl(q, (xx - .003, yy, zz), (xx + .0012, yy, zz), .0036, .0006)
        a = np.arctan2(y - yy, z - zz); rr = norm(y - yy, z - zz) * (1 + .08 * np.cos(6 * a))
        d = union(d, smax(s, -np.maximum(rr - .0018, xx - .0006 - q[0]), .0003))
    t = chain(p, [((0, -.034, -.030), .0034), ((0, -.047, -.0385), .003), ((0, -.060, -.0395), .003), ((0, -.071, -.034), .003)], .004)
    d = union(d, np.maximum(t - .001, np.abs(x) - .0043))
    d = union(d, chain(p, [((.0285, .066, -.050), .0036), ((.0275, .066, -.028), .0028), ((.021, .067, -.010), .0034)], .002))
    plug = cyl(p, (0, 0, .098), (0, 0, .108), .0135, .0015); a = np.arctan2(y, x); rr = norm(x, y) * (1 + .07 * np.cos(6 * a))
    plug = smax(plug, -np.maximum(rr - .0055, .1035 - z), .0006)
    return union(d, plug, cyl(p, (0, -.153, .11), (0, -.153, .135), .0135, .001), cyl(p, (.013, -.0155, .005), (.017, -.0155, .005), .0045, .0008))
def loader(p, base=False):
    x, y, z = p; q = at(p, (0, .1395, -.053)); u = q[1] - F(.10) * q[2]
    wide = 1 - 1.1 * clip(-q[2] - .02, 0, .2)
    d = egg((q[0] / wide, u, q[2]), (0, 0, 0), (.0705, .0585, .1285), 2.55) * F(.93)
    if base: return d, q, u
    d = d + F(.0021) * smooth(-rect(u - .021, q[2] - .012, .0165, .064, .012), 0, .0025) * smooth(np.abs(q[0]), .03, .04)
    d = d - F(.0022) * smooth(np.abs(u), .0062, .0046) + F(.0024) * smooth(np.abs(u), .0011, .0004)
    for i in range(6): d = d + F(.0032) * smooth(-rect(u + .026, q[2] - .035 - i * .0085, .011, .0021, .002), 0, .0012) * smooth(np.abs(q[0]), .02, .03)
    d = smin(d, cyl(p, (0, .072, -.042), (0, .10, -.042), .0205, .002), .012)
    ring = cyl(at(p, (0, .188, .004), .11), (0, -.012, 0), (0, .0045, 0), .0515, .0025)
    d = smin(d, ring, .006)
    return union(d, box(p, (0, .148, .0745), (.014, .013, .005), .003))
def accent(p):
    x, y, z = p; q = sides(p); d = cyl(p, (0, 0, -.198), (0, 0, -.186), .0176, .0012)
    d = union(d, box(q, (.0222, .0198, -.062), (.0012, .0016, .046), .0007))
    b, l, u = loader(p, True)
    for i in range(3): d = union(d, np.maximum(np.maximum(b - .0009, -b - .002), np.maximum(rect(u + .024 - .5 * (l[2] + .047 - i * .013), l[2] + .047 - i * .013, .011, .0036, .0008), .03 - np.abs(l[0]))))
    return d
MARKER = [metal, rubber, steel, accent, loader]

# --- hands: the grip axis is vertical through the origin --------------------
def bones(R, trigger):
    out = []
    for i in range(4):
        y = .036 - i * .0232; r = [.0112, .0114, .0109, .0098][i]; s = R + r
        k = (R * .55 + .031, y - .001 * i, .012 - .35 * s)
        if i == 0 and trigger: pts = [k, (.036, .038, -.040), (.026, .041, -.062), (.004, .040, -.074)]
        else: pts = [k, (s * .72, y, -s * .98), (-s * .30, y - .001, -s * 1.12), (-s * .98, y - .001, -s * .42)]
        out.append((pts, r))
    return out
def thumb(R): return [(.045 + R * .3, -.012, .034), (R * .75 + .006, .036, R + .017), (-R * .40, .050, R + .011), (-R - .008, .049, R * .25)]
WRIST = np.array([.056, -.034, .056])
def glove(R, trigger):
    def f(p):
        fingers = None; palm = None
        for pts, r in bones(R, trigger):
            c = chain(p, [(pts[0], r * 1.10), (pts[1], r * 1.06), (pts[2], r * .98), (pts[3], r * .84)], .003)
            for a, b in zip(pts[1:3], pts[:2]):   # cloth gathers at each joint
                d = np.array(a) - np.array(b); d /= np.linalg.norm(d); t = sum(v * F(e) for v, e in zip(at(p, a), d))
                c = c + F(.0007) * np.cos(t * F(1500)) * np.exp(-(t / F(.0065)) ** 2)
            fingers = c if fingers is None else smin(fingers, c, .0022)
            m = cone(p, tuple(WRIST + (0, (pts[0][1]) * .45, -.004)), pts[0], .0205, r * 1.22); palm = m if palm is None else smin(palm, m, .014)
        t = thumb(R); th = chain(p, [(t[0], .0185), (t[1], .0142), (t[2], .0128), (t[3], .0108)], .006)
        d = smin(smin(palm, fingers, .005), th, .010)
        d = smin(d, cone(p, tuple(WRIST), tuple(WRIST + (.012, -.012, .032)), .0265, .031), .016)
        d = d + F(.0010) * folds(p, 5, 95, 5) * smooth(p[2], -.02, .03)
        seam = np.abs(p[1] - .004 - .15 * p[2]); return d + F(.0009) * np.exp(-(seam / F(.0009)) ** 2) * smooth(p[2], .0, .02)
    return f
def guards(R, trigger):
    f = glove(R, trigger)
    def g(p):
        d = f(p); r = None
        for i, (pts, w) in enumerate(bones(R, trigger)):
            for j, (a, b, l) in enumerate(((pts[0], pts[1], .0105), (pts[1], pts[2], .0075))):
                a, b = np.array(a), np.array(b); c = a if j == 0 else a * .45 + b * .55
                e = norm(*[v * F(s) for v, s in zip(at(p, c + (.004, 0, 0)), (1, 1.05, 1))]) - F(l + .0032)
                y = np.abs(p[1] - F(c[1])) - F(w * .72)
                k = smax(smax(d - F(.0034 - .0008 * j), np.maximum(e, y), .0016), -(d + .001), .0004)
                r = k if r is None else union(r, k)
        back = np.array(WRIST) * .5 + np.array([.052 + R * .2, .002, -.002]) * .5 + (.008, 0, 0)
        q = at(p, back); plate = np.maximum(rect(q[1], q[2], .026, .019, .008), -q[0] - .004)
        slot = np.abs(np.mod(q[1] + F(.0055), F(.011)) - F(.0055)) - F(.0009)
        k = smax(smax(d - .0032, plate, .002), -np.maximum(np.maximum(slot, d * -1 + .0014), np.abs(q[2]) - .013), .0006)
        return union(r, smax(k, -(d + .001), .0004))
    return g
def mirror(f): return lambda p: f(flip(p))

# --- forearm: z runs from the elbow to the wrist at the origin ---------------
def sleeve(p):
    x, y, z = p; a = np.arctan2(y, x); r = norm(x * F(.97), y)
    w = np.interp(z, [-.42, -.30, -.16, -.075, -.05, -.03], [.068, .067, .060, .051, .047, .046]).astype(F)
    g = np.sin(z * 92 + 1.6 * np.sin(a + .6) + 1.1 * np.sin(2 * a + z * 20)) * .5 + .5
    w = w + F(.0042) * (g ** 2 - .4) * smooth(-z, .055, .11) + F(.003) * folds(p, 11, 62)
    return smax(smax(r - w, np.abs(z + .225) - .195, .004), .006 - np.abs(r - w + .006) - 1, .001)
def gauntlet(p):
    x, y, z = p; r = norm(x, y); a = np.arctan2(y, x)
    w = np.interp(z, [-.092, -.075, -.045, -.015, .012, .03], [.0555, .054, .0468, .0438, .042, .036]).astype(F)
    w = w + F(.0014) * folds(p, 21, 80, 5) - F(.0012) * np.exp(-((z + .083) / F(.0012)) ** 2) + F(.0008) * np.cos(z * 900) * smooth(np.abs(z + .02), .012, .006)
    return smax(smax(r - w, np.abs(z + .032) - .060, .005), -np.maximum(r - w + .005, z + .055), .002)
def strap(p):
    x, y, z = p; r = norm(x, y); a = np.arctan2(y, x)
    d = smax(np.abs(r - .0478) - .0023, np.abs(z + .036) - .0135, .0015)
    tab = smax(smax(np.abs(r - .0505) - .002, np.abs(z + .036) - .0115, .001), (np.abs(a - .7) - .55) * F(.045), .003)
    return union(d, tab)
def piping(p):
    x, y, z = p; return norm(norm(x, y) - F(.0553), z + .0905) - .0021

# --- helmet: centred on the head -------------------------------------------
def skull(p):
    d = egg(p, (0, .038, .016), (.113, .130, .130), 2.15)
    d = smin(d, egg(p, (0, -.045, -.050), (.094, .092, .100), 2.3), .03)
    return smin(d, egg(p, (0, -.092, -.103), (.046, .040, .046), 2.4), .035)
def window(p):
    x, y, z = p; low = .020 * np.exp(-(x / F(.021)) ** 2)
    v = y - F(.022) - .06 * x * x / F(.0081) * F(.12)
    return np.maximum(rect(x, v - low * .5 * smooth(-v, -.01, .03), .0905, .0445 , .034) + low * smooth(-v, .0, .03) * .55, z + .012)
def helmet(p):
    x, y, z = p; q = sides(p); b = skull(p); w = window(p)
    d = b - F(.0035) * smooth(np.abs(x), .017, .013) * smooth(y, .075, .10)
    d = d + F(.002) * np.exp(-((np.abs(x) - .058 - .12 * (z - .02)) / F(.0013)) ** 2) * smooth(y, .085, .095)
    cup = egg(q, (.101, -.012, .020), (.021, .052, .046), 2.8); d = smin(d, cup, .008)
    c = norm(y + .012, z - .020)
    for r in (.012, .021, .030): d = smax(d, -np.maximum(np.maximum(np.abs(c - r) - .0017, .1125 - q[0]), .35 - np.abs(np.sin(np.arctan2(y + .012, z - .02) * 1.5))* 1.1), .001)
    peak = egg(p, (0, .083, -.108), (.092, .0085, .060), 2.5, -.20); d = smin(d, peak, .012)
    d = smax(d, -np.maximum(w, -(b + .017)), .003)
    s = q[0] - .3 * (y + .07); i = clip(np.round((s - .036) / .0125), 0, 3)
    vent = np.maximum(np.maximum(np.abs(s - .036 - i * F(.0125)) - .0026, np.abs(y + .068 + i * F(.004)) - .021 + i * F(.0025)), z + .05)
    j = clip(np.round((y + .083) / .0095), -2, 1); mouth = np.maximum(np.maximum(np.abs(y + .083 - j * F(.0095)) - .0022, np.abs(x) - .021), z + .08)
    d = smax(d, -np.maximum(np.minimum(vent, mouth), -(b + .009)), .0012)
    neck = egg(p, (0, -.150, .052), (.082, .085, .100), 2.2); d = smax(d, -neck, .006)
    edge = np.abs(smax(b, -neck, .002)) ; return smax(d, -.128 - y, .006)
def lens(p): return smax(skull(p) + .0075, window(p) - .003, .001)
def seal(p):
    b = skull(p); w = window(p); d = smax(np.abs(w + .001) - .0052, np.abs(b + .003) - .0062, .003)
    x, y, z = p; v = y - .018 - .10 * z
    band = smax(smax(np.abs(b - .0022) - .0022, np.abs(v) - .0165, .001), .0 - z, .002)
    band = band + F(.0008) * smooth(np.abs(np.abs(v) - F(.0125)), .0012, .0004)
    return union(d, band, box(sides(p), (.116, .022, .0), (.0055, .0215, .0125), .003))
def badge(p):
    x, y, z = p; b = skull(p); d = None
    for i in range(3):
        k = np.maximum(np.maximum(b - .0011, -b - .002), np.maximum(rect(y - .083 - .55 * (z - .03 - i * .014), z - .03 - i * .014, .0125, .0040, .001), .05 - np.abs(x)))
        d = k if d is None else union(d, k)
    return d
HELMET = [helmet, lens, seal, badge]

# --- back gear, armband -----------------------------------------------------
def tubes(p, grow=0., cap=True):
    x, y, z = p; d = None
    for i in range(-2, 3):
        c = np.array([i * .066, 0, .150 - .009 * i * i]); t = .035 * i
        q = at(p, tuple(c + (0, 1.016, 0)), 0, 0, t); r = norm(q[0], q[2]); yy = q[1]
        w = np.interp(yy, [-.112, -.104, .07, .088, .096, .112], [.024, .0295, .0310, .0310, .0325, .0325]).astype(F)
        k = smax(r - w - F(grow), np.abs(yy) - .112, .004)
        if cap:
            k = k + F(.0016) * np.exp(-((yy - .0915) / F(.0012)) ** 2)
            k = union(k, box(q, (0, .108, .031), (.009, .007, .005), .002))
        d = k if d is None else union(d, k)
    return d
def harness(p):
    x, y, z = p; t = tubes(p, .0042, False); u = tubes(p, .001, False)
    d = None
    for c, h in ((.955, .024), (1.038, .017)):
        k = smax(smax(smin(t, t, .01), np.abs(y - c) - h, .003), -(u), .001); k = k + F(.0007) * np.sin(y * 1500)
        d = k if d is None else union(d, k)
    plate = box(p, (0, .99, .098 - 0), (.150, .078, .016), .010); plate = plate + 1.5 * x * x * F(.5)
    pouch = box(p, (0, 1.265, .130), (.112, .100, .0355), .013)
    pouch = pouch - F(.0016) * smooth(np.abs(np.maximum(np.abs(x) - .099, np.abs(y - 1.265) - .087)), .0035, .002) + F(.0008) * folds(p, 31, 70)
    straps = box(sides(p), (.082, 1.17, .118), (.013, .055, .008), .003)
    return union(d, plate * F(.9), pouch, straps)
def band(p):
    x, y, z = p; a = np.arctan2(z, x); r = norm(x, z)
    w = .0735 + .0022 * np.sin(y * 130 + 1.4 * np.sin(2 * a)) + F(.0022) * folds(p, 41, 60) - .0016 * np.exp(-((np.abs(y) - .037) / F(.0013)) ** 2)
    return smax(smax(r - w, np.abs(y) - .0465, .004), -(r - w + .009), .003)

def pod(p):   # z runs from the open mouth to the base
    x, y, z = p; r = norm(x, y); a = np.arctan2(y, x)
    w = np.interp(z, [0, .004, .022, .024, .060, .225, .240, .249], [.0385, .0395, .0395, .0365, .0368, .0355, .0335, .026]).astype(F)
    w = w - F(.0009) * np.exp(-((np.abs(z - .14) - .055) / F(.0016)) ** 2) - F(.0010) * smooth(np.cos(a * 18), .2, .8) * smooth(np.abs(z - .013), .008, .006)
    d = smax(r - w, np.abs(z - .1245) - .1245, .002)
    return union(smax(d, -np.maximum(r - .0325, z - .2), .001), box(p, (0, .041, .012), (.010, .004, .010), .002))
# name: (field, voxel, low corner, high corner, occluders, ground transform)
PARTS = {
    'gun-metal': (metal, .0008, (-.03, -.170, -.495), (.032, .097, .117), MARKER),
    'gun-rubber': (rubber, .0011, (-.055, -.212, -.155), (.055, .212, .356), MARKER),
    'gun-steel': (steel, .0006, (-.03, -.172, -.492), (.036, .076, .137), MARKER),
    'gun-accent': (accent, .0007, (-.078, -.02, -.2), (.078, .19, .03), MARKER),
    'gun-loader': (loader, .0013, (-.078, .066, -.19), (.078, .206, .086), MARKER),
    'helmet': (helmet, .0016, (-.128, -.135, -.180), (.128, .178, .152), HELMET),
    'helmet-lens': (lens, .0018, (-.1, -.04, -.16), (.1, .08, .0), [lens, seal]),
    'helmet-seal': (seal, .0013, (-.126, -.04, -.165), (.126, .085, .156), HELMET),
    'helmet-badge': (badge, .0012, (-.12, .055, .01), (.12, .12, .08), [helmet, badge]),
    'pods': (tubes, .0016, (-.175, .89, .07), (.175, 1.14, .20), [tubes, harness]),
    'harness': (harness, .0018, (-.175, .90, .07), (.175, 1.375, .195), [tubes, harness]),
    'armband': (band, .0016, (-.081, -.05, -.081), (.081, .05, .081), [band]),
    'sleeve': (sleeve, .0018, (-.078, -.078, -.43), (.078, .078, -.02), [sleeve, gauntlet]),
    'gauntlet': (gauntlet, .0012, (-.062, -.062, -.096), (.062, .062, .032), [sleeve, gauntlet, strap]),
    'cuff': (strap, .001, (-.056, -.056, -.052), (.056, .056, -.02), [gauntlet, strap]),
    'pod': (pod, .0014, (-.042, -.042, -.004), (.042, .048, .252), [pod]),
    'piping': (piping, .0009, (-.06, -.06, -.095), (.06, .06, -.086), [gauntlet, piping]),
}
for n, R, t, s in (('right', .0215, True, 1), ('left', .0205, False, -1), ('open', .0385, False, -1)):
    g, k = glove(R, t), guards(R, t)
    if s < 0: g, k = mirror(g), mirror(k)
    lo, hi = np.array([-R - .028, -.085, -R - .05]), np.array([.105, .072, .105])
    if s < 0: lo[0], hi[0] = -hi[0], -lo[0]
    PARTS['hand-' + n] = (g, .001, tuple(lo), tuple(hi), [g, k])
    PARTS['guard-' + n] = (k, .0008, tuple(lo), tuple(hi), [g, k])

def evaluate(f, P):
    out = np.empty(len(P), F)
    for i in range(0, len(P), 400000): out[i:i + 400000] = f(tuple(P[i:i + 400000].T.astype(F)))
    return out
def gradient(f, P, e):
    g = np.stack([evaluate(f, P + d) - evaluate(f, P - d) for d in np.eye(3, dtype=F) * F(e)], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9), np.linalg.norm(g, axis=1) / (2 * e)
def nets(f, h, lo, hi):
    ax = [np.arange(a - 2 * h, b + 2 * h, h, dtype=F) for a, b in zip(lo, hi)]; n = [len(a) for a in ax]
    V = np.empty(n, F); y, z = np.meshgrid(ax[1], ax[2], indexing='ij'); y, z = y.ravel(), z.ravel()
    for i in range(0, n[0], 6):
        c = ax[0][i:i + 6]; x = np.repeat(c, len(y))
        V[i:i + 6] = f((x, np.tile(y, len(c)), np.tile(z, len(c)))).reshape(len(c), n[1], n[2])
    s = V < 0; cnt = np.zeros([a - 1 for a in n], np.int8)
    O = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cut = lambda A, o: A[o[0]:n[0] - 1 + o[0], o[1]:n[1] - 1 + o[1], o[2]:n[2] - 1 + o[2]]
    for o in O: cnt += cut(s, o)
    cell = np.argwhere((cnt > 0) & (cnt < 8)); index = np.full(cnt.shape, -1, np.int32); index[tuple(cell.T)] = np.arange(len(cell))
    val = {o: V[tuple((cell + o).T)] for o in O}; acc = np.zeros((len(cell), 3), F); w = np.zeros(len(cell), F)
    for a in O:
        for d in range(3):
            if a[d]: continue
            b = tuple(v + (k == d) for k, v in enumerate(a)); va, vb = val[a], val[b]; m = (va < 0) != (vb < 0)
            t = np.where(m, va / np.where(m, va - vb, 1), 0); q = np.tile(np.array(a, F), (len(cell), 1)); q[:, d] = t
            acc[m] += q[m]; w[m] += 1
    P = np.array([a[0] for a in ax], F) + (cell + acc / w[:, None]) * F(h); tris = []
    for d in range(3):
        a, b = (d + 1) % 3, (d + 2) % 3; e = [slice(None)] * 3; g = [slice(None)] * 3; e[d], g[d] = slice(0, -1), slice(1, None)
        S0, S1 = s[tuple(e)], s[tuple(g)]; E = np.argwhere(S0 != S1); E = E[(E[:, a] > 0) & (E[:, b] > 0) & (E[:, a] < n[a] - 1) & (E[:, b] < n[b] - 1)]
        inside = S0[tuple(E.T)]; A, B = np.eye(3, dtype=int)[a], np.eye(3, dtype=int)[b]
        q = np.stack([index[tuple((E - o).T)] for o in (A * 0, A, A + B, B)], 1); q[~inside] = q[~inside][:, ::-1]
        tris += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    return P, np.concatenate(tris)
def build(job):
    name, out = job; f, h, lo, hi, scene = PARTS[name]; P, T = nets(f, h, lo, hi)
    for _ in range(3):
        N, l = gradient(f, P, h * .35); P = P - N * np.clip(evaluate(f, P) / np.maximum(l, .4), -h, h)[:, None]
    N, _ = gradient(f, P, h * .5)
    # Triangles must face the same way as the field.
    c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); m = (c * N[T].sum(1)).sum(1) < 0; T[m] = T[m][:, ::-1]
    every = lambda q: union(*[g(q) for g in scene]); ao = np.zeros(len(P), F); total = 0
    for d in (.003, .007, .015, .03, .055):
        k = 1 / (1 + d * 40); ao += k * np.clip(1 - evaluate(every, P + N * F(d)) / d, 0, 1); total += k
    a = np.cross(N, np.where(np.abs(N[:, :1]) > .8, [[0, 1, 0]], [[1, 0, 0]])); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(N, a); e = F(.0016)
    edge = sum(evaluate(f, P + s * v * e) for v in (a, b) for s in (-1, 1)) / (4 * e)
    uv = np.stack([1 - .92 * (ao / total) ** .9, np.clip(edge * 2.4 - .12, 0, 1)], 1)
    v = np.concatenate([P, N, uv], 1).astype(F)
    np.concatenate([[len(v)], v.ravel(), T.ravel()]).astype(F).tofile(Path(out) / (name + '.raw'))
    return f'{name:14s} {len(v):7d} v {len(T):7d} tris'
if __name__ == '__main__':
    out, names = sys.argv[1], sys.argv[2:] or list(PARTS); Path(out).mkdir(parents=True, exist_ok=True)
    with Pool(6) as pool:
        for line in pool.imap_unordered(build, [(n, out) for n in names], 1): print(line, flush=True)
