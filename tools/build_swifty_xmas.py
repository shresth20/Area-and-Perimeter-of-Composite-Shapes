#!/usr/bin/env python3
"""Dress Swifty for Christmas: a knitted scarf and a Santa hat, drawn into
every frame of every one of his sprite sheets.

    python3 tools/build_swifty_xmas.py [--preview DIR] [--only CLIP,CLIP]

    in   assets/images/swifty/<clip>.webp        his sheets, as handed over
    out  assets/images/swifty-xmas/<clip>.webp   the same sheets, same grids,
                                                 same cells -- dressed

js/mascot.js plays the dressed sheets: only its BASE folder changes, so the
player, the clip table and every placement in css/ and js/ stay as they are.

THE OUTFIT is drawn here, in code, as vector shapes (no picture is pasted
on): a red knitted scarf -- ribbed V stitches, two cream edge stripes and a
row of fair-isle diamonds round the band, a knot on his right, two striped
tails with a cream fringe -- and a red Santa hat with a fluffy cream fur
brim, a sprig of holly, and a soft tip that flops over to his left with a
pompom on the end.

WHY IT LOOKS WORN, NOT STUCK ON
  * It is fitted to him in every frame. Each frame is matched to one of
    three anchor drawings (the standing pose, the confused pose, the puzzle
    pose) by ICP on his body's outline -- the edges a wing, his crest or his
    feet hide are left out of the match -- so the outfit follows him to a
    fraction of a pixel. The head (for the hat) and the torso (for the
    scarf) are placed apart, as the confused pose leans his head further
    than his body.
  * The scarf band is clipped to his own outline in that frame, plus the
    knit's thickness, so it wraps round him rather than ending in a straight
    cut; its stitches crowd together toward his sides, as round a cylinder.
  * A wing in front of his body stays in front of the scarf and hat; the one
    behind stays behind. His beak stays over the scarf. His crest is tucked
    under the hat.
  * Each piece casts a soft shadow on him: the band on his belly, the tails,
    the brim on his forehead.
  * The cloth has weight. The tails hang toward the ground, not along his
    body, and the hat's tip and pompom swing: a damped spring per piece,
    driven by how his body moves frame to frame (a loop is simulated until
    it repeats, so it loops without a jump; a start or stop clip eases into
    the next clip's rest).
  * The start and stop clips cross-fade between two drawings, both seen at
    once, faded. There, the outfit of each drawing fades with it.

Needs Python 3 with Pillow (WebP support), numpy and scipy. Its output is
committed, so the game never needs this to play.
"""
import argparse
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from scipy.spatial import ConvexHull, cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.path.join(ROOT, 'assets', 'images', 'swifty')
OUT_DIR = os.path.join(ROOT, 'assets', 'images', 'swifty-xmas')

CELL = 512          # every sheet is a grid of 512 x 512 cells
SS = 3              # the outfit is drawn at 3x and filtered down
FPS = 20            # the rate the sheets were made at (js/mascot.js)
LOSSLESS_EFFORT = 60    # WebP lossless: 0 fast .. 100 smallest (little gained past this)
LOSSY_QUALITY = 90      # WebP lossy, for a sheet where that is much smaller
SNAP_PX, SNAP_DEG = 0.8, 0.25   # a fit this near the last held one is the same pose

# Every clip, in the chains the player runs them in: a start, a loop, a stop.
CHAINS = [
    (None, 'blinking', None),
    ('wave_start', 'waving', 'wave_stop'),
    ('talk_start', 'talking', 'talk_stop'),
    ('happy_start', 'happy', 'happy_stop'),
    ('confused_start', 'confused', 'confused_stop'),
    ('celebrate_start', 'celebrating', 'celebrate_stop'),
    ('proud_start', 'proud', 'proud_stop'),
    ('puzzle_start', 'puzzleing', 'puzzle_stop'),
]

# ---- his colours, as flat as the art paints them -------------------------
PAL = {
    'body': (48, 176, 160),     # upper body and head
    'face': (128, 216, 184),    # the face patch
    'belly': (248, 176, 96),
    'wing': (32, 152, 144),
    'low': (40, 160, 152),      # the lower body's darker band, and the crest
    'cream': (248, 232, 208),   # eye whites
    'pupil': (32, 24, 32),
    'beak': (240, 110, 72),     # beak, and feet
    'vdk': (8, 134, 126),       # brows, wing tips, crest tip
}
KEYS = list(PAL)
PAL_ARR = np.array([PAL[k] for k in KEYS], dtype=np.int32)
C = {k: i for i, k in enumerate(KEYS)}

# ---- the outfit's colours ------------------------------------------------
RED = (214, 46, 60)
RED_SH = (170, 28, 50)
RED_DK = (128, 18, 40)
RED_HI = (240, 96, 100)
CREAM = (255, 247, 234)
CREAM_SH = (234, 214, 190)
CREAM_DK = (206, 182, 156)
GREEN = (40, 132, 78)
GREEN_SH = (22, 92, 56)
GREEN_HI = (96, 178, 116)
BERRY = (226, 36, 50)
SHADOW_MUL = np.array([0.56, 0.58, 0.72])    # what a shadow multiplies him by

# ======================================================================
# The design, in the reference drawing's pixels (blinking.webp, frame 10:
# the idle's entry frame). Body 145..387 wide at the neck, head top y 88,
# brows from y 128, face patch down to y 303, belly from y 302.
# ======================================================================
# Torso: the scarf band round his neck, where the face patch meets the belly.
BAND_XC, BAND_HW = 266.0, 121.0        # the body's middle and half-width there
BAND_FRONT = 0.10                      # he faces a little to his left (our right)
BAND_TOP = (269.0, 19.0)               # top edge: at the sides, + sag at the front
BAND_BOT = (311.0, 23.0)
BAND_PUFF = 7.0                        # the knit stands this far off his outline
NECK_REF = (266.0, 311.0)              # the neck line's middle (body -> lower band)
KNOT = (314.0, 309.0)
TAIL_A = dict(at=(306.0, 321.0), a0=-6.0, rest=3.0, length=72.0, w0=14.5, w1=17.5,
              fringe=7, stripes=((0.44, 0.56), (0.68, 0.80)))
TAIL_B = dict(at=(329.0, 317.0), a0=4.0, rest=15.0, length=58.0, w0=12.5, w1=15.5,
              fringe=6, stripes=((0.40, 0.54), (0.66, 0.80)))

# Head: the Santa hat. Its brim arches over his brow and runs down the sides
# of his head (it is above his eyes, so it is seen from a little below),
# highest at the front of his face (x 280: he looks a little to our right).
BRIM_XC, BRIM_HW = 267.5, 110.5        # x 157..378
BRIM_APEX = 0.113                      # the front, in brim widths from its middle
BRIM_LOW = (112.0, 32.0)               # lower edge: at the front, + drop to the sides
BRIM_UP = (86.5, 28.5)
# Its crown stays below y 47: at the top of his highest hop (celebrating,
# 41 px up) that is still inside the cell.
HAT = [(163, 124), (166, 101), (176, 82), (192, 67), (213, 56), (238, 50), (264, 47),
       (290, 48), (315, 51), (338, 58), (359, 71), (377, 87), (391, 106), (400, 124),
       (405, 138), (397, 139), (388, 124), (378, 112), (368, 105), (350, 108), (300, 116),
       (230, 122)]
HAT_HINGE = (330.0, 59.0)              # the tip bends about here
HAT_TIP = (404.0, 140.0)
POMPOM_R = 19.0
CREASE = [(318, 52), (338, 63), (353, 79), (363, 99)]
HOLLY = (206.0, 112.0)                 # the sprig, on the brim at his right

# ======================================================================
# Reading the sheets
# ======================================================================
def load_sheet(name):
    im = np.asarray(Image.open(os.path.join(SRC_DIR, name + '.webp')).convert('RGBA'))
    cols, rows = im.shape[1] // CELL, im.shape[0] // CELL
    frames = []
    for i in range(cols * rows):
        r, c = divmod(i, cols)
        cell = im[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL]
        frames.append(cell.copy())
    # trailing empty cells stay empty
    n = len(frames)
    while n and frames[n - 1][..., 3].max() < 8:
        n -= 1
    return frames, n, cols, rows


def classify(cell):
    rgb = cell[..., :3].astype(np.int32)
    d = ((rgb[:, :, None, :] - PAL_ARR[None, None]) ** 2).sum(-1)
    lab = d.argmin(-1)
    lab[cell[..., 3] < 128] = -1
    return lab


class Frame:
    """One cell, read: what is body, what is in front, what is crest."""

    def __init__(self, cell):
        self.cell = cell
        lab = self.lab = classify(cell)
        solid = lab >= 0
        ys, xs = np.nonzero(solid)
        top, h = ys.min(), ys.max() - ys.min()
        wingish = (lab == C['wing']) | (lab == C['vdk'])
        # the crest: dark feathers on top of his head
        crest = np.zeros_like(solid)
        comp, n = ndimage.label((lab == C['low']) | (lab == C['vdk']) | (lab == C['wing']))
        air = ndimage.binary_dilation(~solid, iterations=2)
        for i in range(1, n + 1):
            m = comp == i
            if np.nonzero(m)[0].mean() < top + 0.22 * h and (m & air).any():
                crest |= m
        # feet: beak-coloured, low down
        feet = np.zeros_like(solid)
        comp, n = ndimage.label(lab == C['beak'])
        beak_front = np.zeros_like(solid)
        for i in range(1, n + 1):
            m = comp == i
            if np.nonzero(m)[0].mean() > top + 0.78 * h:
                feet |= m
            else:
                beak_front |= m
        removed = (wingish & ~crest) | crest | feet
        u = solid & ~removed
        u = ndimage.binary_opening(u, iterations=1)
        comp, n = ndimage.label(u)
        if n > 1:
            sizes = ndimage.sum(u, comp, range(1, n + 1))
            u = comp == (1 + int(np.argmax(sizes)))
        u = ndimage.binary_fill_holes(u)
        self.union = u
        edge = u & ~ndimage.binary_erosion(u)
        near = ndimage.binary_dilation(removed, iterations=4)
        py, px = np.nonzero(edge & ~near)
        self.outline = np.stack([px, py], 1).astype(float)
        # the body's hull: his round outline, where a wing hides it too
        uy, ux = np.nonzero(u)
        pts = np.stack([ux, uy], 1)
        hull = ConvexHull(pts)
        img = Image.new('L', (CELL, CELL), 0)
        ImageDraw.Draw(img).polygon([tuple(map(float, pts[v])) for v in hull.vertices], fill=255)
        self.hull = np.asarray(img) > 127
        # in front of him: a wing over his body (a wing component that reaches
        # well inside the hull); his beak; anything not his colours (a puzzle
        # piece is beak-coloured, so it is caught with the beak)
        front = beak_front.copy()
        inner = ndimage.binary_erosion(self.hull, iterations=6)
        comp, n = ndimage.label(wingish & ~crest)
        for i in range(1, n + 1):
            m = comp == i
            if (lab[m] == C['wing']).mean() < 0.3:
                continue                      # brows and the like: behind the hat
            if (m & inner).sum() > 0.12 * m.sum():
                front |= m
        self.front = front
        self.crest = crest
        self.solid = solid

    def neck(self):
        """The neck line (body -> lower band), as (slope, intercept)."""
        lab = self.lab
        up = lab[:-2] == C['body']
        dn = (lab[1:-1] == C['low']) & (lab[2:] == C['low'])
        hit = up & dn
        hit[:200] = False
        pts = []
        for x in range(CELL):
            ys = np.nonzero(hit[:, x])[0]
            if len(ys):
                pts.append((x, ys[0] + 1))
        P = np.array(pts, float)
        A = np.vstack([P[:, 0], np.ones(len(P))]).T
        m, b = np.linalg.lstsq(A, P[:, 1], rcond=None)[0]
        for _ in range(5):
            r = np.abs(P[:, 1] - (m * P[:, 0] + b))
            keep = r < max(2.0, np.percentile(r, 80))
            m, b = np.linalg.lstsq(A[keep], P[keep, 1], rcond=None)[0]
        return m, b


# ======================================================================
# Fitting: 2x3 matrices [A | t], p' = A p + t
# ======================================================================
def sim(s, ang, t):
    a = math.radians(ang)
    return np.array([[s * math.cos(a), -s * math.sin(a), t[0]],
                     [s * math.sin(a), s * math.cos(a), t[1]]])


def apply(M, P):
    P = np.asarray(P, float)
    return P @ M[:, :2].T + M[:, 2]


def compose(M1, M2):
    A = M1[:, :2] @ M2[:, :2]
    return np.hstack([A, (M1[:, :2] @ M2[:, 2] + M1[:, 2])[:, None]])


def inverse(M):
    Ai = np.linalg.inv(M[:, :2])
    return np.hstack([Ai, (-Ai @ M[:, 2])[:, None]])


def angle_of(M):
    return math.degrees(math.atan2(M[1, 0], M[0, 0]))


def scale_of(M):
    return math.sqrt(abs(np.linalg.det(M[:, :2])))


def umeyama(P, Q):
    mp, mq = P.mean(0), Q.mean(0)
    Pc, Qc = P - mp, Q - mq
    U, S, Vt = np.linalg.svd(Qc.T @ Pc / len(P))
    D = np.eye(2)
    if np.linalg.det(U @ Vt) < 0:
        D[1, 1] = -1
    R = U @ D @ Vt
    s = np.trace(np.diag(S) @ D) / ((Pc ** 2).sum() / len(P))
    return np.hstack([s * R, (mq - s * R @ mp)[:, None]])


def icp(src, dst, starts=(-6, 0, 6), iters=36, trim=85):
    """The similarity that lays outline `src` on outline `dst`, and its
    error (rms px over the best `trim`% of points)."""
    tree = cKDTree(dst)
    best = None
    c = src.mean(0)
    for a0 in starts:
        M = compose(sim(1, a0, dst.mean(0)), sim(1, 0, -c))
        for _ in range(iters):
            d, idx = tree.query(apply(M, src))
            keep = d <= np.percentile(d, trim)
            M = umeyama(src[keep], dst[idx[keep]])
        d, _ = tree.query(apply(M, src))
        ds = np.sort(d)[:int(len(d) * trim / 100)]
        rms = float(np.sqrt(np.mean(ds ** 2)))
        if best is None or rms < best[1]:
            best = (M, rms)
    return best


# ======================================================================
# The anchors: each distinct drawing, with where its head and torso are
# relative to the reference drawing.
# ======================================================================
class Anchor:
    def __init__(self, name, frame, ref=None):
        self.name = name
        self.f = frame
        if ref is None:
            self.head = sim(1, 0, (0, 0))
            self.torso = sim(1, 0, (0, 0))
            return
        # head: the reference head's outline (above the eyes) laid on this one
        head_pts = ref.f.outline[ref.f.outline[:, 1] < 215]
        tree = cKDTree(frame.outline)

        def run(M, iters):
            for _ in range(iters):
                d, idx = tree.query(apply(M, head_pts))
                keep = d <= np.percentile(d, 85)
                M = umeyama(head_pts[keep], frame.outline[idx[keep]])
            d, _ = tree.query(apply(M, head_pts))
            return M, float(np.sqrt(np.mean(np.sort(d)[:int(len(d) * .85)] ** 2)))
        coarse = []
        for a0 in range(-20, 21, 4):
            for dx in (-40, -20, 0, 20, 40):
                for dy in (-30, 0, 30):
                    M0 = compose(sim(1, a0, head_pts.mean(0) + (dx, dy)), sim(1, 0, -head_pts.mean(0)))
                    coarse.append(run(M0, 8))
        coarse.sort(key=lambda r: r[1])
        self.head = min((run(M, 40) for M, _ in coarse[:4]), key=lambda r: r[1])[0]
        # torso: turned as the neck line is, sized as the head, its middle
        # below the head's middle and on the neck line
        m0, _ = ref.f.neck()
        m1, b1 = frame.neck()
        ang = math.degrees(math.atan(m1)) - math.degrees(math.atan(m0))
        s = scale_of(self.head)
        x = apply(self.head, [NECK_REF])[0][0]
        y = m1 * x + b1
        R = sim(s, ang, (0, 0))
        t = np.array([x, y]) - apply(R, [NECK_REF])[0]
        self.torso = sim(s, ang, t)


# ======================================================================
# Drawing
# ======================================================================
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def catmull(points, n=8, closed=False):
    P = np.asarray(points, float)
    if closed:
        P = np.vstack([P[-1], P, P[0], P[1]])
    else:
        P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(P[-2])
    return np.array(out)


def resample(poly, step, closed=True):
    P = np.asarray(poly, float)
    if closed:
        P = np.vstack([P, P[:1]])
    seg = np.hypot(*np.diff(P, axis=0).T)
    cum = np.concatenate([[0], np.cumsum(seg)])
    n = max(3, int(cum[-1] / step))
    at = np.linspace(0, cum[-1], n, endpoint=not closed)
    return np.stack([np.interp(at, cum, P[:, 0]), np.interp(at, cum, P[:, 1])], 1)


def vec(T, v):
    """A direction in the reference drawing, as it lies in the cell."""
    return T[:, :2] @ np.asarray(v, float)


def rot_about(P, c, deg):
    a = math.radians(deg)
    R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
    return (np.asarray(P, float) - c) @ R.T + c


class Canvas:
    """The outfit at SS x, over one cell's box (x0, y0, w, h in cell px)."""

    def __init__(self, box):
        self.x0, self.y0, self.w, self.h = box
        self.W, self.H = self.w * SS, self.h * SS
        self.rgb = np.zeros((self.H, self.W, 3), np.float32)
        self.a = np.zeros((self.H, self.W), np.float32)
        self.shadow = np.zeros((self.H, self.W), np.float32)

    def px(self, P):
        P = np.asarray(P, float)
        return (P - (self.x0, self.y0)) * SS

    def _img(self):
        return Image.new('L', (self.W, self.H), 0)

    def mask(self, polys=(), circles=(), lines=(), blur=0.0):
        """Shapes as a coverage mask over the canvas, drawn (and blurred)
        over their own box only."""
        shapes = []
        pts = []
        for p in polys:
            q = self.px(p)
            if len(q) >= 3:
                shapes.append(('p', q, 0))
                pts.append(q)
        for (cx, cy), r in circles:
            q = self.px([(cx, cy)])[0]
            shapes.append(('c', q, r * SS))
            pts.append(np.array([q - r * SS, q + r * SS]))
        for line, width in lines:
            q = self.px(line)
            wpx = max(1, int(round(width * SS)))
            shapes.append(('l', q, wpx))
            pts.append(np.vstack([q - wpx, q + wpx]))
        out = np.zeros((self.H, self.W), np.float32)
        if not pts:
            return out
        P = np.vstack(pts)
        pad = int(math.ceil(3 * blur * SS)) + 2
        x0 = max(0, int(math.floor(P[:, 0].min())) - pad)
        y0 = max(0, int(math.floor(P[:, 1].min())) - pad)
        x1 = min(self.W, int(math.ceil(P[:, 0].max())) + pad)
        y1 = min(self.H, int(math.ceil(P[:, 1].max())) + pad)
        if x1 <= x0 or y1 <= y0:
            return out
        img = Image.new('L', (x1 - x0, y1 - y0), 0)
        d = ImageDraw.Draw(img)
        o = np.array([x0, y0], float)
        for kind, q, r in shapes:
            q = q - o
            if kind == 'p':
                d.polygon([tuple(v) for v in q], fill=255)
            elif kind == 'c':
                d.ellipse((q[0] - r, q[1] - r, q[0] + r, q[1] + r), fill=255)
            else:
                d.line([tuple(v) for v in q], fill=255, width=r, joint='curve')
                for v in (q[0], q[-1]):
                    d.ellipse((v[0] - r / 2, v[1] - r / 2, v[0] + r / 2, v[1] + r / 2), fill=255)
        if blur > 0:
            img = img.filter(ImageFilter.GaussianBlur(blur * SS))
        out[y0:y1, x0:x1] = np.asarray(img, np.float32) / 255.0
        return out

    def grid(self):
        ys = self.y0 + (np.arange(self.H, dtype=np.float32) + 0.5) / SS
        xs = self.x0 + (np.arange(self.W, dtype=np.float32) + 0.5) / SS
        return np.meshgrid(xs, ys)

    @staticmethod
    def _reach(m):
        rows = np.flatnonzero(m.any(1))
        if not len(rows):
            return None
        cols = np.flatnonzero(m.any(0))
        return slice(rows[0], rows[-1] + 1), slice(cols[0], cols[-1] + 1)

    def paint(self, m, rgb, op=1.0):
        b = self._reach(m > 0.002)
        if b is None:
            return
        a = m[b] * op
        self.rgb[b] = np.asarray(rgb, np.float32) / 255 * a[..., None] + self.rgb[b] * (1 - a[..., None])
        self.a[b] = a + self.a[b] * (1 - a)

    def cast(self, m, op):
        b = self._reach(m > 0.002)
        if b is None:
            return
        a = m[b] * op
        self.shadow[b] = a + self.shadow[b] * (1 - a)

    def down(self):
        """The outfit at cell size: premultiplied rgb, alpha, shadow."""
        def box(x):
            return x.reshape(self.h, SS, self.w, SS, *x.shape[2:]).mean((1, 3))
        return box(self.rgb * self.a[..., None]), box(self.a), box(self.shadow)


def band_edges(u):
    s = np.clip(1 - ((u - BAND_FRONT) / (1 + BAND_FRONT)) ** 2, 0, 1)
    return BAND_TOP[0] + BAND_TOP[1] * s, BAND_BOT[0] + BAND_BOT[1] * s


def brim_edges(u):
    q = ((u - BRIM_APEX) / (1 + BRIM_APEX)) ** 2
    return BRIM_LOW[0] + BRIM_LOW[1] * q, BRIM_UP[0] + BRIM_UP[1] * q


def band_poly(u0=-1.3, u1=1.3, n=60):
    u = np.linspace(u0, u1, n)
    top, bot = band_edges(u)
    x = BAND_XC + u * BAND_HW
    return np.vstack([np.stack([x, top], 1), np.stack([x[::-1], bot[::-1]], 1)])


def tail_shape(spec, T, swing):
    """A scarf tail, hanging from the knot: its outline, a map (s, w) -> px
    over it, and its fringe. Angles are from straight down, + toward +x.
    `swing`: the tail's turn off its rest, in degrees on screen, clockwise
    (as the body's turn is)."""
    at = apply(T, [spec['at']])[0]
    s_k = scale_of(T)
    a0 = math.radians(spec['a0'] - angle_of(T))        # leaves the knot with the body
    a1 = math.radians(spec['rest'] - swing)            # then hangs
    L = spec['length'] * s_k
    n = 28
    s = np.linspace(0, 1, n)
    ang = a0 + (a1 - a0) * smoothstep(0.0, 0.55, s)
    step = L / (n - 1)
    d = np.stack([np.sin(ang), np.cos(ang)], 1)
    spine = np.vstack([at, at + np.cumsum(d[:-1] * step, axis=0)])
    nrm = np.stack([np.cos(ang), -np.sin(ang)], 1)       # across the tail, toward +x
    hw = (spec['w0'] + (spec['w1'] - spec['w0']) * s) * s_k
    hw *= 0.78 + 0.22 * smoothstep(0.0, 0.18, s)         # gathered at the knot

    def at_sw(sv, wv):
        sv = np.clip(np.asarray(sv, float), 0, 1)
        wv = np.asarray(wv, float)
        px = np.interp(sv, s, spine[:, 0])
        py = np.interp(sv, s, spine[:, 1])
        nx = np.interp(sv, s, nrm[:, 0])
        ny = np.interp(sv, s, nrm[:, 1])
        h = np.interp(sv, s, hw)
        return np.stack([px + nx * h * wv, py + ny * h * wv], -1)

    left = at_sw(s, -np.ones(n))
    right = at_sw(s, np.ones(n))
    end = at_sw(np.ones(9), np.linspace(-1, 1, 9))
    outline = np.vstack([left, end, right[::-1]])
    # fringe: strands off the end, along the last direction
    fr = []
    k = spec['fringe']
    for i in range(k):
        w = -0.86 + 1.72 * i / (k - 1)
        base = at_sw([1.0], [w])[0]
        da = a1 + math.radians(4 * math.sin(i * 2.3) + 3 * w)
        ln = (11.0 + 2.0 * math.sin(i * 1.7)) * s_k
        tip = base + ln * np.array([math.sin(da), math.cos(da)])
        mid = (base + tip) / 2 + np.array([math.cos(da), -math.sin(da)]) * 0.8 * math.sin(i * 3.1) * s_k
        fr.append(np.array([base - 1.5 * s_k * np.array([math.sin(da), math.cos(da)]), mid, tip]))
    return outline, at_sw, fr, s_k


def draw_scarf(cv, fr, T, swings, X, Y):
    """The scarf: band, back tail, front tail, knot; and its shadows."""
    s_k = scale_of(T)
    Ti = inverse(T)
    # ---- the band, analytic in the torso's own coordinates -----------------
    bp = cv.px(apply(T, band_poly()))
    pad = 8 * SS
    ys = slice(max(0, int(bp[:, 1].min()) - pad), min(cv.H, int(bp[:, 1].max()) + pad))
    xs = slice(max(0, int(bp[:, 0].min()) - pad), min(cv.W, int(bp[:, 0].max()) + pad))

    def full(a):
        out = np.zeros((cv.H, cv.W), np.float32)
        out[ys, xs] = a
        return out
    Xs, Ys = X[ys, xs], Y[ys, xs]
    xr = Ti[0, 0] * Xs + Ti[0, 1] * Ys + Ti[0, 2]
    yr = Ti[1, 0] * Xs + Ti[1, 1] * Ys + Ti[1, 2]
    u = (xr - BAND_XC) / BAND_HW
    top, bot = band_edges(u)
    inside = (yr >= top) & (yr <= bot) & (np.abs(u) < 1.35)
    band = inside.astype(np.float32) * fr.clip_up[ys, xs]
    v = (yr - top) / np.maximum(bot - top, 1)
    # stitches crowd toward his sides, as round a cylinder
    phi = np.arcsin(np.clip(u / 1.06, -1, 1))
    ncol = 23
    col = (phi / math.pi + 0.5) * ncol
    cf = col - np.floor(col)
    rv = v * 6.2
    chev = np.abs(((rv - 1.15 * np.abs(cf - 0.5)) % 1.0) - 0.5)
    vline = (chev < 0.11).astype(np.float32)
    sep = (np.abs(cf - 0.5) > 0.44).astype(np.float32)
    # the shadow it casts, on his body below
    sh = (inside & (yr > top + 6)).astype(np.uint8) * 255
    shm = np.asarray(Image.fromarray(sh).filter(ImageFilter.GaussianBlur(3.2 * SS)), np.float32) / 255
    off = int(round(5 * s_k * SS))
    sh2 = np.zeros_like(shm)
    sh2[off:] = shm[:-off]
    cv.cast(full(sh2), 0.55)

    cv.paint(full(band), RED)
    # roundness: darker at his sides, a soft light along the upper front
    side = smoothstep(0.45, 1.08, np.abs(u))
    cv.paint(full(band * side), RED_SH, 0.75)
    cv.paint(full(band * smoothstep(0.55, 1.0, v) * (1 - side)), RED_SH, 0.35)
    hi = np.exp(-((u + 0.25) / 0.45) ** 2) * np.exp(-((v - 0.28) / 0.2) ** 2)
    cv.paint(full(band * hi), RED_HI, 0.45)
    # knit
    cv.paint(full(band * vline), RED_DK, 0.32)
    cv.paint(full(band * sep * (1 - side * 0.6)), RED_DK, 0.28)
    # cream edge stripes and a row of fair-isle diamonds
    for v0, v1 in ((0.13, 0.22), (0.78, 0.87)):
        stripe = band * ((v >= v0) & (v <= v1))
        cv.paint(full(stripe), CREAM, 0.95)
        cv.paint(full(stripe * side), CREAM_DK, 0.6)
    dcol = col * 0.5
    df = dcol - np.floor(dcol)
    dia = ((np.abs(df - 0.5) * 2 * 0.9 + np.abs(v - 0.5) * 2 * 4.2) < 0.55) & (np.abs(u) < 1.0)
    cv.paint(full(band * dia), CREAM, 0.9)
    cv.paint(full(band * dia * side), CREAM_DK, 0.55)
    # the top edge rolls over a little: a thin light line
    cv.paint(full(band * ((v >= 0.0) & (v < 0.06))), RED_HI, 0.5)

    # ---- the tails: the back one, then the front one over it ----------------
    shapes = [tail_shape(spec, T, swing) for spec, swing in ((TAIL_B, swings[1]), (TAIL_A, swings[0]))]
    for k, (spec, (outline, at_sw, fringe, sk)) in enumerate(zip((TAIL_B, TAIL_A), shapes)):
        back = k == 0
        cv.cast(cv.mask(polys=[outline + (3.5 * sk, 3.5 * sk)], blur=2.6), 0.5)
        m = cv.mask(polys=[outline])
        fm = cv.mask(lines=[(f, 3.4 * sk) for f in fringe])
        cv.paint(fm, CREAM)
        cv.paint(fm * cv.mask(lines=[(f[1:], 2.0 * sk) for f in fringe]), CREAM_SH, 0.6)
        cv.paint(m, RED)
        for s0, s1 in spec['stripes']:
            sp = np.array([at_sw(s0, -1.05), at_sw(s0, 1.05), at_sw(s1, 1.05), at_sw(s1, -1.05)])
            cv.paint(m * cv.mask(polys=[sp]), CREAM)
        # knit columns: V stitches down the tail
        vs = []
        for wc in (-0.66, 0.0, 0.66):
            for r in np.arange(0.04, 1.0, 0.085):
                vs.append((np.array([at_sw(r, wc - 0.3), at_sw(r + 0.045, wc), at_sw(r, wc + 0.3)]), 1.25 * sk))
        cv.paint(m * cv.mask(lines=vs), RED_DK, 0.3)
        # roundness: shade down its +x side, light down the other
        ss = np.linspace(0, 1, 12)
        cv.paint(m * cv.mask(polys=[np.vstack([at_sw(ss, 0.35), at_sw(ss[::-1], 1.2)])], blur=2.2), RED_SH, 0.55)
        cv.paint(m * cv.mask(polys=[np.vstack([at_sw(ss, -1.2), at_sw(ss[::-1], -0.6)])], blur=1.8), RED_HI, 0.3)
        # under the knot, in its shade
        top_sh = np.array([at_sw(0, -1.2), at_sw(0, 1.2), at_sw(0.22, 1.2), at_sw(0.22, -1.2)])
        cv.paint(m * cv.mask(polys=[top_sh], blur=3), RED_DK, 0.4)
        if back:
            cv.paint(m, RED_DK, 0.22)
            cv.paint(fm, CREAM_DK, 0.3)
            # the front tail's shade on it
            fo = shapes[1][0]
            sh = cv.mask(polys=[fo + (3 * sk, 2 * sk)], blur=2.4)
            cv.paint((m + fm).clip(0, 1) * sh, RED_DK, 0.45)

    # ---- the knot: the wrap, pulled flat and a little askew ---------------
    kc = apply(T, [KNOT])[0]
    t = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    rx, ry = 23.0 * s_k, 16.5 * s_k
    ang = math.radians(-22 + angle_of(T))
    R = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    shape = np.stack([rx * np.cos(t) * (1 + 0.08 * np.cos(2 * t)),
                      ry * np.sin(t) * (1 - 0.12 * np.cos(t))], 1)
    knot = shape @ R.T + kc
    cv.cast(cv.mask(polys=[knot + (2.5 * s_k, 4 * s_k)], blur=2.5), 0.4)
    km = cv.mask(polys=[knot])
    cv.paint(km, RED)
    # knit: V stitches running along the wrap
    kv = []
    for row in np.linspace(-0.62, 0.62, 4):
        for col in np.linspace(-0.8, 0.8, 7):
            p = kc + R @ np.array([col * rx, row * ry])
            kv.append((np.array([p + R @ np.array([-2.6 * s_k, -1.6 * s_k]), p + R @ np.array([0, 1.6 * s_k]),
                                 p + R @ np.array([2.6 * s_k, -1.6 * s_k])]), 1.2 * s_k))
    cv.paint(km * cv.mask(lines=kv), RED_DK, 0.3)
    # the fold across it, shade below the fold and round its lower edge
    fold = np.array([kc + R @ np.array([x * rx, (0.18 + 0.25 * x * x) * ry]) for x in np.linspace(-0.85, 0.85, 9)])
    below = np.vstack([fold, [kc + R @ np.array([0.9 * rx, 1.3 * ry]), kc + R @ np.array([-0.9 * rx, 1.3 * ry])]])
    cv.paint(km * cv.mask(polys=[below], blur=1.5), RED_SH, 0.6)
    cv.paint(km * cv.mask(lines=[(fold, 2.2 * s_k)], blur=0.6), RED_DK, 0.55)
    cv.paint(km * cv.mask(lines=[(fold + R @ np.array([0, -2.2 * s_k]), 1.6 * s_k)], blur=0.8), RED_HI, 0.45)
    cv.paint(km * cv.mask(circles=[(tuple(kc + R @ np.array([-0.35 * rx, -0.45 * ry])), 7 * s_k)], blur=3),
             RED_HI, 0.3)
    rim = cv.mask(polys=[knot]) - cv.mask(polys=[(shape * 0.86) @ R.T + kc + (0.5 * s_k, -1.2 * s_k)])
    cv.paint(np.clip(rim, 0, 1) * cv.mask(polys=[knot + (0, 3 * s_k)], blur=1.0), RED_DK, 0.35)


def hat_points(T, swing):
    """The hat's outline and its creases, its tip bent by `swing` degrees
    (the tip bends more the further along it is)."""
    def bend(P):
        P = np.asarray(P, float)
        w = smoothstep(HAT_HINGE[0] - 6, HAT_TIP[0] - 4, P[:, 0])
        out = np.empty_like(P)
        for i, (p, wi) in enumerate(zip(P, w)):
            out[i] = rot_about([p], HAT_HINGE, swing * wi)[0]
        return out
    hat = bend(catmull(HAT, n=6, closed=True))
    crease = bend(catmull(CREASE, n=6))
    tip = bend([HAT_TIP])[0]
    return apply(T, hat), apply(T, crease), apply(T, [tip])[0]


def brim_outline():
    u = np.linspace(-1, 1, 40)
    low, up = brim_edges(u)
    x = BRIM_XC + u * BRIM_HW
    # rounded ends: half-ellipses joining the edges
    def cap(sign):
        lo, hi = brim_edges(np.array([sign * 1.0]))
        cy, ry = (lo[0] + hi[0]) / 2, (lo[0] - hi[0]) / 2
        cx = BRIM_XC + sign * BRIM_HW
        tt = np.linspace(-math.pi / 2, math.pi / 2, 10)
        if sign < 0:
            tt = tt[::-1]
        return np.stack([cx + sign * 9 * np.cos(tt), cy + ry * np.sin(tt) * (-1 if sign < 0 else 1)], 1)
    top = np.stack([x, up], 1)
    bottom = np.stack([x[::-1], low[::-1]], 1)
    right = cap(1)
    right = right if right[0, 1] < right[-1, 1] else right[::-1]
    left = cap(-1)
    left = left if left[0, 1] > left[-1, 1] else left[::-1]
    return np.vstack([top, right, bottom, left])


def fluffy(outline, r, step, out):
    """Little puffs round an outline: (centres, radius)."""
    P = resample(outline, step)
    c = P.mean(0)
    n = P - c
    n /= np.maximum(np.hypot(*n.T), 1e-6)[:, None]
    return [((p + n_ * out)[0], (p + n_ * out)[1]) for p, n_ in zip(P, n)], r


def draw_hat(cv, fr, T, swing):
    s_k = scale_of(T)
    hat, crease, tip = hat_points(T, swing - angle_of(T))
    brim = apply(T, brim_outline())
    # ---- shadows on him: the brim on his forehead ---------------------------
    bs = cv.mask(polys=[brim + (0, 4.5 * s_k)], blur=3.0)
    cv.cast(bs, 0.6)
    # ---- the hat ------------------------------------------------------------
    hm = cv.mask(polys=[hat])
    cv.paint(hm, RED)
    # velvet: light on its upper left, shade under the fold and low down
    hl = cv.mask(lines=[(apply(T, catmull([(196, 80), (214, 62), (240, 54), (270, 52)], n=5)), 11 * s_k)], blur=5)
    cv.paint(hm * hl, RED_HI, 0.55)
    under = cv.mask(polys=[np.vstack([crease, apply(T, [(400, 132), (346, 100)])])], blur=2.5)
    cv.paint(hm * under, RED_SH, 0.7)
    cv.paint(hm * cv.mask(lines=[(crease, 2.4 * s_k)], blur=0.7), RED_DK, 0.6)
    cv.paint(hm * cv.mask(lines=[(crease + vec(T, (-3.5, -2.5)), 2.0 * s_k)], blur=1.0), RED_HI, 0.45)
    ao = cv.mask(polys=[brim + (0, -7 * s_k)], blur=4)
    cv.paint(hm * ao, RED_DK, 0.45)
    # ---- the fur brim ---------------------------------------------------------
    circles, r = fluffy(brim, 4.3 * s_k, 6.2 * s_k, 1.2 * s_k)
    fm = cv.mask(polys=[brim], circles=[(c, r) for c in circles])
    cv.paint(fm, CREAM)
    u = np.linspace(-1, 1, 30)
    low, up = brim_edges(u)
    lowpts = apply(T, np.stack([BRIM_XC + u * BRIM_HW, low], 1))
    bsh = cv.mask(lines=[(lowpts + (0, -1.5 * s_k), 9 * s_k)], blur=3)
    cv.paint(fm * bsh, CREAM_SH, 0.8)
    ends = cv.mask(circles=[(apply(T, [(BRIM_XC + sgn * (BRIM_HW + 6),
                                        float(np.mean(brim_edges(np.array([sgn * 1.0]))) + 2))])[0],
                             15 * s_k) for sgn in (-1, 1)], blur=4)
    cv.paint(fm * ends, CREAM_SH, 0.7)
    # tufts
    rng = np.random.RandomState(7)
    tufts = []
    for _ in range(26):
        uu = rng.uniform(-0.95, 0.95)
        lo, hi_ = brim_edges(np.array([uu]))
        vv = rng.uniform(0.25, 0.8)
        p = np.array([BRIM_XC + uu * BRIM_HW, hi_[0] + (lo[0] - hi_[0]) * vv])
        a = rng.uniform(-0.6, 0.6)
        q = [p + (-2.6 * math.cos(a), -1.1), p + (0, 0.9), p + (2.6 * math.cos(a), -1.1)]
        tufts.append((apply(T, q), 1.1 * s_k))
    cv.paint(fm * cv.mask(lines=tufts, blur=0.5), CREAM_DK, 0.3)
    su = np.linspace(-0.75, 0.15, 8)
    shine_pts = np.stack([BRIM_XC + su * BRIM_HW, brim_edges(su)[1] + 6], 1)
    shine = cv.mask(lines=[(apply(T, shine_pts), 6 * s_k)], blur=2.5)
    cv.paint(fm * shine, (255, 255, 255), 0.6)
    # ---- holly ----------------------------------------------------------------
    hc = np.array(HOLLY)
    leaves = []
    for ang, ln in ((-160.0, 23.0), (-40.0, 21.0)):
        a = math.radians(ang)
        d = np.array([math.cos(a), math.sin(a)])
        nrm = np.array([-d[1], d[0]])
        t = np.linspace(0, 1, 25)
        wid = 6.0 * np.sin(np.pi * t) ** 0.8 * (1 + 0.32 * np.maximum(0, np.sin(t * 3 * np.pi * 2 + 0.6)))
        side1 = hc + np.outer(t * ln, d) + np.outer(wid, nrm)
        side2 = hc + np.outer(t * ln, d) - np.outer(wid, nrm)
        leaf = np.vstack([side1, side2[::-1]])
        leaves.append((apply(T, leaf), apply(T, [hc, hc + d * ln * 0.92])))
    lsh = cv.mask(polys=[lf + (1.2 * s_k, 2 * s_k) for lf, _ in leaves], blur=1.4)
    cv.paint(lsh * fm, CREAM_DK, 0.6)
    for lf, rib in leaves:
        lm = cv.mask(polys=[lf])
        cv.paint(lm, GREEN)
        cv.paint(lm * cv.mask(polys=[np.vstack([lf[:25], rib[::-1]])], blur=0.8), GREEN_SH, 0.55)
        cv.paint(lm * cv.mask(lines=[(rib, 1.3 * s_k)]), GREEN_HI, 0.8)
    berries = [hc + (2.5, -4.0), hc + (-4.5, 1.5), hc + (5.5, 3.5)]
    for b in berries:
        bp = apply(T, [b])[0]
        cv.paint(cv.mask(circles=[((bp[0] + 0.8 * s_k, bp[1] + 1.4 * s_k), 4.9 * s_k)], blur=0.9), RED_DK, 0.5)
        bm = cv.mask(circles=[(bp, 4.6 * s_k)])
        cv.paint(bm, BERRY)
        cv.paint(bm * cv.mask(circles=[((bp[0] + 1.6 * s_k, bp[1] + 1.8 * s_k), 3.6 * s_k)], blur=1.0), RED_SH, 0.6)
        cv.paint(cv.mask(circles=[((bp[0] - 1.5 * s_k, bp[1] - 1.6 * s_k), 1.3 * s_k)]), (255, 240, 235), 0.9)
    # ---- the pompom -------------------------------------------------------------
    pc = tip + vec(T, (2, 4))
    pr = POMPOM_R * s_k
    ring = np.stack([pc[0] + pr * np.cos(np.linspace(0, 2 * math.pi, 40, endpoint=False)),
                     pc[1] + pr * np.sin(np.linspace(0, 2 * math.pi, 40, endpoint=False))], 1)
    circles, r = fluffy(ring, 4.2 * s_k, 6.0 * s_k, 0.6 * s_k)
    cv.cast(cv.mask(circles=[((pc[0] + 3 * s_k, pc[1] + 4 * s_k), pr)], blur=3), 0.35)
    pm = cv.mask(circles=[(pc, pr)] + [(c, r) for c in circles])
    cv.paint(pm, CREAM)
    cv.paint(pm * cv.mask(circles=[((pc[0] + 6 * s_k, pc[1] + 7 * s_k), pr * 0.95)], blur=4), CREAM_SH, 0.85)
    cv.paint(pm * cv.mask(circles=[((pc[0] - 6 * s_k, pc[1] - 7 * s_k), pr * 0.42)], blur=3), (255, 255, 255), 0.75)
    pt = []
    for i in range(9):
        a = i * 2.39996
        rr = pr * 0.62 * math.sqrt((i + 0.5) / 9)
        p = pc + rr * np.array([math.cos(a), math.sin(a)])
        q = [p + (-2.6 * s_k, -1.0 * s_k), p + (0, 1.0 * s_k), p + (2.6 * s_k, -1.0 * s_k)]
        pt.append((np.array(q), 1.2 * s_k))
    cv.paint(pm * cv.mask(lines=pt, blur=0.5), CREAM_DK, 0.3)


# ======================================================================
# Dressing one frame
# ======================================================================
class Pose:
    """Where the outfit goes in one frame: the head's and torso's matrices
    (reference -> cell), and the swing of its loose parts."""

    def __init__(self, head, torso, swings=(0.0, 0.0, 0.0)):
        self.head, self.torso, self.swings = head, torso, list(swings)


def outfit_layer(fr, pose, box):
    cv = Canvas(box)
    X, Y = cv.grid()
    # the band stands off his outline by the knit's thickness
    up = ndimage.binary_dilation(fr.hull, iterations=int(round(BAND_PUFF * scale_of(pose.torso))))
    upi = Image.fromarray((up * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0))
    x0, y0, w, h = box
    upi = upi.crop((x0, y0, x0 + w, y0 + h)).resize((w * SS, h * SS), Image.BILINEAR)
    fr.clip_up = np.asarray(upi, np.float32) / 255
    draw_scarf(cv, fr, pose.torso, pose.swings[:2], X, Y)
    draw_hat(cv, fr, pose.head, pose.swings[2])
    return cv.down()


def bbox_for(fr, poses):
    ys, xs = np.nonzero(fr.solid)
    pts = [np.array([[xs.min(), ys.min()], [xs.max(), ys.max()]], float)]
    for p in poses:
        pts.append(apply(p.head, [(150, 30), (430, 170)]))
        pts.append(apply(p.torso, [(120, 250), (400, 430)]))
    P = np.vstack(pts)
    x0 = int(max(0, math.floor(P[:, 0].min()) - 24))
    y0 = int(max(0, math.floor(P[:, 1].min()) - 24))
    x1 = int(min(CELL, math.ceil(P[:, 0].max()) + 24))
    y1 = int(min(CELL, math.ceil(P[:, 1].max()) + 24))
    return x0, y0, x1 - x0, y1 - y0


def dress(fr, layers, crest_masks):
    """Lay the outfit layers (each: weight, Frame it was fitted to, Pose)
    over the cell."""
    cell = fr.cell.astype(np.float32) / 255
    rgb, alpha = cell[..., :3].copy(), cell[..., 3].copy()
    # his crest is tucked under the hat
    crest = np.zeros((CELL, CELL), bool)
    for m in crest_masks:
        crest |= m
    crest = ndimage.binary_dilation(crest, iterations=2) & ~(fr.lab == C['body'])
    crest_soft = np.asarray(Image.fromarray((crest * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)),
                            np.float32) / 255
    alpha *= 1 - crest_soft
    poses = [p for _, _, p in layers]
    box = bbox_for(fr, poses)
    x0, y0, w, h = box
    O_rgb = np.zeros((h, w, 3), np.float32)
    O_a = np.zeros((h, w), np.float32)
    O_sh = np.zeros((h, w), np.float32)
    for wgt, f_fit, pose in layers:
        prgb, pa, psh = outfit_layer(f_fit, pose, box)
        O_rgb += wgt * prgb
        O_a += wgt * pa
        O_sh += wgt * psh
    sl = (slice(y0, y0 + h), slice(x0, x0 + w))
    # shadows fall only on his body: not on the air, not on the wing behind him
    hull = np.asarray(Image.fromarray((fr.hull * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0)),
                      np.float32)[sl] / 255
    on_him = hull * (alpha[sl] > 0.5)
    k = (O_sh * on_him)[..., None]
    rgb[sl] = rgb[sl] * (1 - k * (1 - SHADOW_MUL))
    # the outfit over him (premultiplied over straight)
    a_old = alpha[sl]
    prem = rgb[sl] * a_old[..., None]
    prem = O_rgb + prem * (1 - O_a[..., None])
    a_new = O_a + a_old * (1 - O_a)
    rgb_new = np.where(a_new[..., None] > 1e-4, prem / np.maximum(a_new[..., None], 1e-4), 0)
    # what is in front of him stays in front
    fs = np.asarray(Image.fromarray((fr.front * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.55)),
                    np.float32)[sl] / 255
    fs = np.clip(fs * 1.25, 0, 1)
    orig = cell[sl]
    rgb_new = rgb_new * (1 - fs[..., None]) + orig[..., :3] * fs[..., None]
    a_new = a_new * (1 - fs) + orig[..., 3] * fs
    rgb[sl], alpha[sl] = rgb_new, a_new
    out = np.dstack([rgb, alpha])
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)


# ======================================================================
# Motion: the loose parts swing
# ======================================================================
# The loose parts: (lever from its pivot to its weight, in the reference
# drawing; natural frequency rad/s; damping; how strongly the body's
# acceleration swings it, 1/px; how much of the body's turn it takes up).
LOOSE = [
    dict(lever=(0.05, 1.0), w0=2 * math.pi * 1.5, z=0.32, gain=1 / 72.0, follow=0.5),    # tail A
    dict(lever=(0.26, 0.97), w0=2 * math.pi * 1.65, z=0.32, gain=1 / 58.0, follow=0.5),  # tail B
    dict(lever=(0.72, 0.69), w0=2 * math.pi * 1.8, z=0.28, gain=1 / 110.0, follow=0.4),  # hat tip
]


def simulate(track, spec, periodic=False, start=(0.0, 0.0), passes=6):
    """A damped pendulum on a moving pivot. track: per frame (x, y, the
    body's turn in degrees). Turns are on screen, clockwise + (as a matrix's
    angle is with y down). Gives the part's turn per frame, in degrees, and
    its state at the end (rad, rad/s). A loop is run until it repeats."""
    n = len(track)
    if n == 0:
        return [], start
    P = np.array([t[:2] for t in track], float)
    ang = np.radians([t[2] for t in track])
    dt = 1.0 / FPS
    Pp = np.vstack([P[-1:], P, P[:1]]) if periodic else np.vstack([P[:1], P, P[-1:]])
    acc = (Pp[2:] - 2 * Pp[1:-1] + Pp[:-2]) / dt ** 2
    lx, ly = spec['lever']
    w0, z, gain, follow = spec['w0'], spec['z'], spec['gain'], spec['follow']
    phi, vel = start
    out = []
    for _ in range(passes if periodic else 1):
        out = []
        for i in range(n):
            target = follow * ang[i]
            torque = ly * acc[i, 0] - lx * acc[i, 1]      # inertia's turn on it
            sub = 12
            h = dt / sub
            for _ in range(sub):
                a = -w0 * w0 * (phi - target) - 2 * z * w0 * vel + gain * torque
                vel += a * h
                phi += vel * h
            out.append(math.degrees(phi))
    return out, (phi, vel)


def swings_for(tracks, periodic, start_state=None):
    """Per frame: [tail A, tail B, hat tip] turns, in degrees."""
    res = []
    for k, spec in enumerate(LOOSE):
        st = start_state[k] if start_state else (0.0, 0.0)
        r, _ = simulate(tracks[k], spec, periodic=periodic, start=st)
        res.append([round(v, 2) for v in r])
    return [list(x) for x in zip(*res)]


# ======================================================================
# Main
# ======================================================================
def snap(fits):
    """Frames where he holds still get exactly one placement: a fit within
    SNAP_PX / SNAP_DEG of the first of its run takes that one's (his blink
    squashes him by under a pixel; the outfit need not chase it). So a held pose is drawn
    the same in every cell -- no shimmer -- and a repeated cell stays a
    repeat, which the lossless sheet stores for next to nothing."""
    out = []
    run = None
    for pose, anchor, rms in fits:
        if run is not None:
            rp, ra = run
            same = (ra == anchor
                    and np.abs(pose.head[:, 2] - rp.head[:, 2]).max() < SNAP_PX
                    and np.abs(pose.torso[:, 2] - rp.torso[:, 2]).max() < SNAP_PX
                    and abs(angle_of(pose.head) - angle_of(rp.head)) < SNAP_DEG
                    and abs(scale_of(pose.head) - scale_of(rp.head)) < 0.004)
            if same:
                out.append((Pose(rp.head.copy(), rp.torso.copy()), anchor, rms))
                continue
        run = (pose, anchor)
        out.append((pose, anchor, rms))
    return out


def encode(sheet, path):
    """The sheet as WebP: lossless (as the originals are) unless a near-
    lossless lossy copy, its alpha still exact, is a good deal smaller --
    as it is when every cell is different (he is hopping)."""
    import io
    img = Image.fromarray(sheet)
    a = io.BytesIO()
    img.save(a, 'WEBP', lossless=True, quality=LOSSLESS_EFFORT, method=6)
    b = io.BytesIO()
    img.save(b, 'WEBP', quality=LOSSY_QUALITY, alpha_quality=100, method=6)
    best, kind = (a, 'lossless') if a.tell() <= 1.3 * b.tell() else (b, 'lossy q%d' % LOSSY_QUALITY)
    with open(path, 'wb') as f:
        f.write(best.getvalue())
    return kind, best.tell()


def lerp_weight(cells_pm, k):
    A, B, F = cells_pm[0], cells_pm[-1], cells_pm[k]
    D = B - A
    den = float((D * D).sum())
    return 0.0 if den <= 0 else float(np.clip(((F - A) * D).sum() / den, 0, 1))


def premult(cell):
    c = cell.astype(np.float32) / 255
    return np.concatenate([c[..., :3] * c[..., 3:], c[..., 3:]], -1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', help='also write a contact sheet per clip here')
    ap.add_argument('--only', help='comma-separated clips')
    args = ap.parse_args()
    only = set(args.only.split(',')) if args.only else None

    print('reading the anchors')
    ref_frames, _, _, _ = load_sheet('blinking')
    ref = Anchor('ref', Frame(ref_frames[10]))
    anchors = [ref,
               Anchor('confused', Frame(load_sheet('confused')[0][0]), ref),
               Anchor('puzzle', Frame(load_sheet('puzzleing')[0][0]), ref)]
    for a in anchors:
        print('  %-9s head %+.1f deg x%.3f   torso %+.1f deg x%.3f' % (
            a.name, angle_of(a.head), scale_of(a.head), angle_of(a.torso), scale_of(a.torso)))

    def fit(fr, prefer):
        order = sorted(anchors, key=lambda a: 0 if a.name == prefer else 1)
        best = None
        for a in order:
            M, rms = icp(a.f.outline, fr.outline)
            if best is None or rms < best[2]:
                best = (a, M, rms)
            if rms < 0.9:
                break
        a, M, rms = best
        return Pose(compose(M, a.head), compose(M, a.torso)), a.name, rms

    os.makedirs(OUT_DIR, exist_ok=True)
    loop_state = {}
    for start, loop, stop in CHAINS:
        names = [n for n in (start, loop, stop) if n]
        if only and not only.intersection(names):
            continue
        prefer = 'confused' if loop.startswith('confused') else 'puzzle' if loop.startswith('puzzle') else 'ref'
        sheets = {}
        for name in names:
            cells, n, cols, rows = load_sheet(name)
            frames = [Frame(c) for c in cells[:n]]
            fits = snap([fit(f, prefer) for f in frames])
            sheets[name] = dict(cells=cells, n=n, cols=cols, rows=rows, frames=frames, fits=fits)
            print('  %-16s %2d frames  worst fit %.2f px' % (name, n, max(f[2] for f in fits)))

        def tracks(name):
            fits = sheets[name]['fits']
            out = []
            for anchor_pt, which in ((TAIL_A['at'], 'torso'), (TAIL_B['at'], 'torso'), (HAT_HINGE, 'head')):
                tr = []
                for pose, _, _ in fits:
                    M = pose.torso if which == 'torso' else pose.head
                    p = apply(M, [anchor_pt])[0]
                    tr.append((p[0], p[1], angle_of(M)))
                out.append(tr)
            return out

        # the loop first: simulated until it repeats
        L = sheets[loop]
        L['swings'] = swings_for(tracks(loop), periodic=True)
        loop0 = L['swings'][0]
        rest = [0.0, 0.0, 0.0]

        def settle_to(sw, target, k=4):
            n = len(sw)
            for i in range(n):
                w = smoothstep(n - 1 - k, n - 1, np.array(float(i)))
                sw[i] = [a * (1 - w) + b * w for a, b in zip(sw[i], target)]
            return sw

        for name, begin, end in ((start, rest, loop0), (stop, loop0, rest)):
            if not name:
                continue
            S = sheets[name]
            st = [(math.radians(b), 0.0) for b in begin]
            sw = swings_for(tracks(name), periodic=False, start_state=st)
            S['swings'] = settle_to(sw, end)
            S['ends'] = (begin, end)
        for name in names:
            sw = np.array(sheets[name]['swings'])
            if np.abs(sw).max() > 0.5:
                print('  %-16s swings (deg)  tail A %+.0f..%+.0f  tail B %+.0f..%+.0f  hat tip %+.0f..%+.0f' % (
                    (name,) + tuple(v for k in range(3) for v in (sw[:, k].min(), sw[:, k].max()))))

        for name in names:
            if only and name not in only:
                continue
            S = sheets[name]
            cells, n = S['cells'], S['n']
            out_cells = [c.copy() for c in cells]
            is_trans = name in (start, stop)
            dissolve = False
            if is_trans:
                (pa, aa, _), (pb, ab, _) = S['fits'][0], S['fits'][n - 1]
                moved = (aa != ab or abs(angle_of(pa.head) - angle_of(pb.head)) > 1.0 or
                         np.abs(pa.head[:, 2] - pb.head[:, 2]).max() > 3)
                dissolve = moved
            pm = [premult(c) for c in cells[:n]] if dissolve else None
            for i in range(n):
                fr = S['frames'][i]
                pose = S['fits'][i][0]
                pose.swings = S['swings'][i]
                if dissolve and 0 < i < n - 1:
                    t = lerp_weight(pm, i)
                    A, B = S['frames'][0], S['frames'][n - 1]
                    pA, pB = S['fits'][0][0], S['fits'][n - 1][0]
                    pA = Pose(pA.head, pA.torso, S['ends'][0])
                    pB = Pose(pB.head, pB.torso, S['ends'][1])
                    layers = [(1 - t, A, pA), (t, B, pB)]
                    out_cells[i] = dress(fr, layers, [A.crest, B.crest, fr.crest])
                else:
                    out_cells[i] = dress(fr, [(1.0, fr, pose)], [fr.crest])
            sheet = np.zeros((S['rows'] * CELL, S['cols'] * CELL, 4), np.uint8)
            for i, c in enumerate(out_cells):
                r, cc = divmod(i, S['cols'])
                sheet[r * CELL:(r + 1) * CELL, cc * CELL:(cc + 1) * CELL] = c
            kind, size = encode(sheet, os.path.join(OUT_DIR, name + '.webp'))
            print('  wrote %s.webp  %s, %d KB%s' % (name, kind, size // 1024, '  (cross-fade)' if dissolve else ''))
            if args.preview:
                os.makedirs(args.preview, exist_ok=True)
                k = min(n, 10)
                idx = np.linspace(0, n - 1, k).round().astype(int)
                strip = np.full((CELL, CELL * k, 3), 226, np.uint8)
                for j, i in enumerate(idx):
                    c = out_cells[i].astype(np.float32)
                    a = c[..., 3:] / 255
                    strip[:, j * CELL:(j + 1) * CELL] = (c[..., :3] * a + 226 * (1 - a)).astype(np.uint8)
                Image.fromarray(strip).save(os.path.join(args.preview, name + '.png'))


if __name__ == '__main__':
    main()
