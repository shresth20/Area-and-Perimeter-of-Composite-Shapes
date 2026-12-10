#!/usr/bin/env python3
"""Turn Swifty's sled film (a GIF) into the pieces the opening plays.

    python3 tools/build_intro.py [GIF]

    GIF  default: source/art/swiftee-sled.gif   the film as it was handed over

The film is 720 x 300, 78 frames on a flat navy night (#0d1b4a): a reindeer
pulls Swifty in on a sled, Swifty hops out, and the sled leaves him standing.
In the GIF all of that happens inside its own 720 px -- the reindeer comes in
at its left edge and the sled goes out at its right one. The opening wants
more: the sled running in from past the WINDOW's left edge, Swifty landing in
the window's middle, and the sled running on out past its right edge. So the
film is taken apart into two layers the game places for itself:

    the sled    the reindeer and the sled (and Swifty, while he rides), every
                frame pinned to the sled's place at rest -- the game carries
                it along a path of its own: in from off the window, to a
                stand, and away off the other side
    the snow    Swifty once he has landed, and the snow thrown up round him:
                it stays where it is

The GIF's sled is only whole up to frame 55 on its way out (after that the
reindeer runs off the GIF's edge), so its run-off is made up from the film's
own pieces: the empty sled of frames 52-55 hitched to the reindeer's gallop
from the ride in (frames 12-23, one whole stride: frame 24 is frame 12
again), looped for as long as the sled is still in the window.

A GIF cannot be paused, sought or skipped, and it loops; the lesson needs all
of that (Skip lands the end, Replay starts it again, reduced motion shows the
end at once). So the pieces are cut out of the navy and packed into an atlas,
and js/swifty.js draws them on a canvas from a GSAP tween:

    assets/images/intro/sled-<n>.webp   the atlas pages (WebP with alpha)
    js/intro-film.js                    the table (window.SledFilm)

CUTTING OUT. A pixel near the navy is the night (clear); every patch of night
that reaches the frame's edge, or is big enough to be a gap (between legs,
under the sled), is taken out. A pixel more than RIM px from the night is
drawing and stays exactly as drawn, fully solid, whatever its colour -- so a
pupil, a closed eye's line or a dark outline can never be keyed into a hole.
Only the rim -- the pixels touching the night -- is softened: each takes the
colour of the nearest solid pixel, with an alpha measured along the line from
the navy to that colour, so no navy fringe is left round the cut-outs. A rim
pixel that is no blend of the two (a dark line drawn on the edge) stays solid.

SNOW. The film's snow was drawn for the night: white puffs whose dim edges
and shading sit near the navy, which on the game's light snow would be dark
specks, like dirt. So a faint wisp over the night is white mist, and the
spray the sled throws up (and the snow left round Swifty) is made white, as
see-through as it was dim (whiten) -- never anything of Swifty's own. His
landing's puff, drawn over his belly as pale rings, would read as holes in
him on the game's snow: he is shown clean instead, the puff behind him.

THE TABLE (window.SledFilm), every place in the film's own pixels:
    cels     [page, sx, sy, w, h, dx, dy]: a crop of an atlas page, drawn at
             (dx, dy) -- for a sled cel, with the sled at rest
    sled     the sled layer's cel for each step (-1: none); from `loop` to
             its end the steps repeat while the sled runs off
    snow     the snow layer's cel for each step (-1: none); past its end, none
    ms       one step
    arrive   the step the sled comes to a stand on (its way in ends there)
    leave    the step it sets off on
    pull     its pull away: it is `pull` x s^2 px along, s seconds after
             `leave` -- the GIF's own start, fitted
    handoff  the step the film's Swifty takes his last pose on: the sprite-
             sheet Swifty takes his place there, and no snow cel holds him
             after it (his landing's puff is kept behind him, never over him)
    rest     the sled at rest, with the snow it throws: back and front, in px
    mid      the landed Swifty's middle, across: the game puts it in the
             window's middle
    swifty   the sprite Swifty's 512 px cell (assets/images/swifty/
             blinking.webp, the idle's entry frame) over the landed Swifty, so
             one swaps for the other without a jump

Swifty wears his Christmas scarf and Santa hat here too (OUTFIT): the very
drawing tools/build_swifty_xmas.py puts on the sprite sheets, laid on him
frame by frame by fitting the sheets' reference outline to his. Its loose
ends swing with his ride and are still by the time the sprite takes over;
while he sits, the sled's side hides what hangs below the knot.

Needs Python 3 with Pillow (WebP support), numpy and scipy. Its output is
committed, so the game never needs this to play.
"""
import json
import math
import os
import sys
import types

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from scipy.spatial import ConvexHull, cKDTree

import build_swifty_xmas as xmas

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'images', 'intro')
JS_PATH = os.path.join(ROOT, 'js', 'intro-film.js')
SPRITE = os.path.join(ROOT, 'assets', 'images', 'swifty', 'blinking.webp')
SPRITE_COLS = 7          # blinking.webp is a 7 x 6 grid of 512 px cells
SPRITE_FRAME = 10        # the idle's entry frame (js/mascot.js IDLE_ENTRY)
CELL = 512

# ---- cutting out -------------------------------------------------------------
NIGHT = np.array([13, 27, 74], dtype=float)   # the film's flat background
WHITE = np.array([255, 255, 255], dtype=float)
CLEAR = 10.0             # this close to the navy (RGB distance) is the night
SOLID = 38.0             # this far from it is surely drawing
RIM = 2.0                # px: only this close to the night is a pixel softened
MIN_HOLE = 6             # px: an enclosed speck of navy smaller than this is drawing
DRAWN = 48.0             # a rim pixel this far off every navy-to-colour blend is drawing
SPRAY_Y = 200            # px: the snow thrown up is below this (the runners, the hooves)

# ---- the film's beats, by GIF frame --------------------------------------------
STRIDE = list(range(12, 24))     # one gallop stride: frame 24 is frame 12 again
STRIDES_IN = 3                   # strides on the way in, before it slows
SLOWING = list(range(24, 35))    # the gallop slowing to a stand
AT_REST = 31                     # the sled stands still from here: its place is "rest"
HOP = list(range(35, 44))        # Swifty jumps out of the sled
LANDED = list(range(44, 54))     # he lands; the sled sets off on GO
GO = 49                          # the empty sled's own picture at rest, too
PUFF = [47, 48]                  # his landing's snow puff, drawn over him: he is
CLEAN = 77                       # ... shown as in the film's last frame (him alone,
                                 #     the same pose), the puff behind him
SETTLED = 49                     # his last pose from here on: the sprite takes over
LEAVING = [54, 55]               # the last frames with the whole sled in the GIF
TRAIL_TO = 67                    # the snow round Swifty, until it has gone
EMPTY = [52, 53, 54, 55]         # the empty sled the run-off hitches to the stride

# ---- where things stand, in the film's px ---------------------------------------
SPLIT = 300              # left of this is Swifty's patch of snow, right of it the sled's
SPRAY = 45               # px of thrown snow kept behind the sled's back
BOX = (5, 120, 190, 242)  # the sled's box, measured from its back: x0, x1, y0, y1
# the hitch: the run-off's empty sled is laid over the galloping reindeer,
# cut just past the sled's front (above the runners) and past the runners'
# curl (below them), so the sled's own edge covers the join
RUNNERS = 228            # y: the runners and their curl are below this
SLED_TO = (136, 156)     # the empty sled reaches this far past its back (above, below)
DEER_FROM = (128, 153)   # the reindeer is taken from here on (above, below)

# Swifty's Christmas outfit (tools/build_swifty_xmas.py draws it)
OUTFIT = True            # False: the film's Swifty as the GIF draws him
UP = 3                   # it is fitted and drawn at 3x the film: his size in the sheets
FIT_OK = 2.5             # px at 3x: a worse fit (his head turned) is done again at his usual size
SETTLE = 4               # frames over which its loose ends come to rest, before the clean body
SWING = 0.45             # how much of the sheets' swing its loose ends take: the ride shakes far more
SWING_MAX = (26.0, 26.0, 16.0)   # deg, softly: tail A, tail B, hat tip (never over his face)

PAGE = 2048              # the largest atlas page
PAD = 1                  # clear pixels round every crop, so filtering never bleeds


def frames_of(path):
    """Every frame of the GIF, composited, as float RGB, with its duration."""
    im = Image.open(path)
    out = []
    i = 0
    while True:
        try:
            im.seek(i)
        except EOFError:
            break
        rgb = np.asarray(im.convert('RGB'), dtype=float)
        out.append((rgb, int(im.info.get('duration') or 60)))
        i += 1
    return out


def key(rgb):
    """The frame cut out of the navy: an RGBA uint8 array."""
    diff = rgb - NIGHT
    dist = np.sqrt((diff ** 2).sum(axis=2))

    # the night: navy reaching the frame's edge, and enclosed gaps of any size
    navy = dist < CLEAR
    lab, n = ndimage.label(navy)
    keep = np.zeros(n + 1, bool)
    if n:
        sizes = ndimage.sum(np.ones_like(dist), lab, index=np.arange(1, n + 1))
        keep[1:] = sizes >= MIN_HOLE
        edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
        keep[edge[edge > 0]] = True
    night = keep[lab] & navy
    out = rgb.copy()

    # a navy speck inside the drawing takes the colour round it
    speck = navy & ~night
    if speck.any():
        _, (sy, sx) = ndimage.distance_transform_edt(navy, return_indices=True)
        out[speck] = rgb[sy[speck], sx[speck]]

    alpha = np.where(night, 0.0, 1.0)
    rim = ~night & (ndimage.distance_transform_edt(~night) <= RIM)
    solid = (dist >= SOLID) & ~night
    core = ndimage.binary_erosion(solid)              # solid, and not on an edge
    blend = np.zeros(dist.shape, bool)
    if core.any():
        far, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
        colour = rgb[iy, ix]                          # the nearest solid colour
        towards = colour - NIGHT
        reach = (towards ** 2).sum(axis=2)
        along = np.clip((diff * towards).sum(axis=2) / np.maximum(reach, 1), 0.0, 1.0)
        off = np.sqrt(((rgb - (NIGHT + along[..., None] * towards)) ** 2).sum(axis=2))
        blend = rim & ~core & (far <= 2.5) & ~(solid & (off > DRAWN))
        alpha[blend] = along[blend]
        out[blend] = colour[blend]
    # a faint rim pixel with no solid colour near is a wisp of snow mist over
    # the night: white, as much of it as lightens the navy (un-mixed as its
    # own colour it would come out a dark smudge on the game's snow)
    loose = rim & ~core & ~blend & ~solid
    alpha[loose] = mist(rgb)[loose]
    out[loose] = WHITE
    rgba = np.dstack([np.clip(out, 0, 255), alpha * 255.0])
    return np.round(rgba).astype(np.uint8)


def mist(rgb):
    """How white each pixel is over the night: 0 navy, 1 white."""
    snow = WHITE - NIGHT
    return np.clip(((rgb - NIGHT) * snow).sum(axis=2) / (snow ** 2).sum(), 0.0, 1.0)


def whiten(rgba, rgb):
    """The snow the sled throws up, made white. It was drawn for the night:
    white puffs whose dim edges and shading are near the navy, which on the
    game's snow would be dark specks, like dirt. So the spray -- low on the
    ground; white, grey, or a blue-grey (never warm like the reindeer and the
    sled, never as green as Swifty's teal, and if dark, clearly blue, never
    the near-black of an eye) -- is white here, as see-through as it was dim.
    Only ever for the sled's pieces and the loose snow, never for Swifty's."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    ys = np.arange(rgb.shape[0])[:, None]
    cool = ((b >= g - 5) & (g >= r - 4) & (g - r <= 45) & (b - r <= 80)
            & (((r + g + b) / 3 >= 90) | (b - r >= 20)))
    spray = (rgba[..., 3] > 0) & cool & (ys >= SPRAY_Y)
    out = rgba.copy()
    out[spray, :3] = 255
    out[spray, 3] = np.round(mist(rgb)[spray] * 255)
    return out


# ---- where the sled is ----------------------------------------------------------

def back_guess(rgb, from_x=0):
    """The sled's back, roughly: the first column of its brown box."""
    mx = rgb.max(axis=2)
    mn = rgb.min(axis=2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    brown = (sat > 0.45) & (r > g) & (g > b) & (r > 70) & (mx < 235)
    cols = brown[205:240, from_x:].sum(axis=0)
    xs = np.nonzero(cols >= 6)[0]
    return int(xs.min()) + from_x if len(xs) else None


def sled_at(rgb, ref, ref_back, guess, span=14, rise=5):
    """The sled's back in rgb (sub-pixel) and how far it sits below ref's,
    found by matching the sled's box against ref's."""
    x0, x1, y0, y1 = BOX
    tpl = ref[y0:y1, ref_back + x0:ref_back + x1]
    errs = {}
    for dy in range(-rise, rise + 1):
        for s in range(guess - span, guess + span + 1):
            if s + x0 < 0 or s + x1 > rgb.shape[1] or y0 + dy < 0 or y1 + dy > rgb.shape[0]:
                continue
            win = rgb[y0 + dy:y1 + dy, s + x0:s + x1]
            errs[(dy, s)] = float(((win - tpl) ** 2).mean())
    (dy, s), e = min(errs.items(), key=lambda kv: kv[1])
    lo, hi = errs.get((dy, s - 1)), errs.get((dy, s + 1))
    frac = 0.0
    if lo is not None and hi is not None and lo + hi - 2 * e > 1e-6:
        frac = max(-0.5, min(0.5, 0.5 * (lo - hi) / (lo + hi - 2 * e)))
    return s + frac, dy


def placements(rgbs):
    """{frame: (back, dy)}: where the sled's back is in each frame the film
    moves (the riding frames against the loaded sled at rest, the leaving
    ones against the empty sled at rest), and how far it bobs."""
    rest = back_guess(rgbs[AT_REST])
    out = {}
    for f in STRIDE + SLOWING:
        out[f] = sled_at(rgbs[f], rgbs[AT_REST], rest, back_guess(rgbs[f]))
    guess = rest
    for f in range(LANDED[0], max(EMPTY + LEAVING) + 1):
        x, dy = sled_at(rgbs[f], rgbs[GO], rest, guess)
        out[f] = (x, dy)
        guess = int(round(x + max(0.0, x - out.get(f - 1, (x, 0))[0])))
    return rest, out


# ---- pieces ---------------------------------------------------------------------

def moved(rgba, dx, dy=0):
    """rgba moved dx, dy whole pixels, clear where it came from."""
    out = np.zeros_like(rgba)
    h, w = rgba.shape[:2]
    sx0, sx1 = max(0, -dx), min(w, w - dx)
    sy0, sy1 = max(0, -dy), min(h, h - dy)
    if sx1 > sx0 and sy1 > sy0:
        out[sy0 + dy:sy1 + dy, sx0 + dx:sx1 + dx] = rgba[sy0:sy1, sx0:sx1]
    return out


def over(under, top):
    """top laid over under (straight-alpha RGBA uint8)."""
    ua = under[..., 3:].astype(float) / 255
    ta = top[..., 3:].astype(float) / 255
    a = ta + ua * (1 - ta)
    rgb = (top[..., :3] * ta + under[..., :3] * ua * (1 - ta)) / np.maximum(a, 1e-6)
    return np.round(np.dstack([rgb, a * 255])).astype(np.uint8)


def only(rgba, keep):
    """rgba with everything outside the mask `keep` cleared."""
    out = rgba.copy()
    out[~keep] = 0
    return out


def columns(rgba, lo=None, hi=None):
    """The mask of columns lo <= x < hi."""
    xs = np.arange(rgba.shape[1])[None, :]
    m = np.ones(rgba.shape[:2], bool)
    if lo is not None:
        m &= xs >= lo
    if hi is not None:
        m &= xs < hi
    return m


def split_at(rgba, at_top, at_runners):
    """The mask of x >= at_top above the runners and x >= at_runners below."""
    xs = np.arange(rgba.shape[1])[None, :]
    ys = np.arange(rgba.shape[0])[:, None]
    return np.where(ys < RUNNERS, xs >= at_top, xs >= at_runners)


def bbox(alpha, at_least=8):
    ys, xs = np.nonzero(alpha >= at_least)
    if not len(xs):
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def biggest(rgba):
    """rgba with only its largest blob left: Swifty, without the snow round him."""
    lab, n = ndimage.label(rgba[..., 3] > 0, structure=np.ones((3, 3)))
    if n < 2:
        return rgba
    sizes = ndimage.sum(np.ones(lab.shape), lab, index=np.arange(1, n + 1))
    return only(rgba, lab == int(np.argmax(sizes)) + 1)


def pack(sizes):
    """Shelf packing. sizes: [(w, h)] -> [(page, x, y)], [page heights]."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    pages = []                     # each: {'shelves': [[y, h, x]], 'used': height}
    spot = [None] * len(sizes)
    for i in order:
        w, h = sizes[i][0] + 2 * PAD, sizes[i][1] + 2 * PAD
        if w > PAGE or h > PAGE:
            sys.exit('a piece is larger than an atlas page')
        done = False
        for p, page in enumerate(pages):
            for shelf in page['shelves']:
                if h <= shelf[1] and shelf[2] + w <= PAGE:
                    spot[i] = (p, shelf[2] + PAD, shelf[0] + PAD)
                    shelf[2] += w
                    done = True
                    break
            if done:
                break
            if page['used'] + h <= PAGE:
                page['shelves'].append([page['used'], h, w])
                spot[i] = (p, PAD, page['used'] + PAD)
                page['used'] += h
                done = True
                break
        if not done:
            pages.append({'shelves': [[0, h, w]], 'used': h})
            spot[i] = (len(pages) - 1, PAD, PAD)
    return spot, [p['used'] for p in pages]


def swifty_cell(body_rgba):
    """Where the sprite cell goes, in film px, to cover the landed Swifty."""
    film = bbox(body_rgba[:, :, 3], 128)
    sheet = Image.open(SPRITE).convert('RGBA')
    c, r = SPRITE_FRAME % SPRITE_COLS, SPRITE_FRAME // SPRITE_COLS
    cell = np.asarray(sheet.crop((c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL)))
    bird = bbox(cell[:, :, 3], 128)
    fw, fh = film[2] - film[0], film[3] - film[1]
    bw, bh = bird[2] - bird[0], bird[3] - bird[1]
    s = (fw / bw + fh / bh) / 2
    x = (film[0] + film[2]) / 2 - (bird[0] + bird[2]) / 2 * s     # centres
    y = film[3] - bird[3] * s                                      # feet
    return {'x': round(x, 2), 'y': round(y, 2), 'size': round(CELL * s, 2)}


# ---- Swifty's Christmas outfit ----------------------------------------------------

def his_mask(rgba):
    """Swifty in a cut-out frame: the biggest patch of his teal, with what
    of his colours touches it, holes filled."""
    rgb = rgba[:, :, :3].astype(float)
    a = rgba[:, :, 3] > 0
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    teal = a & (g - r > 40) & (b - r > 28) & (g > 80)
    lab, n = ndimage.label(ndimage.binary_closing(teal, iterations=2))
    core = lab == 1 + int(np.argmax(ndimage.sum(teal, lab, range(1, n + 1))))

    def near(name, tol):
        return np.sqrt(((rgb - np.array(xmas.PAL[name], float)) ** 2).sum(axis=2)) < tol
    his = a & (teal | near('belly', 36) | near('beak', 36) | near('cream', 40) | near('pupil', 45))
    lab, _ = ndimage.label(his | core)
    keep = np.unique(lab[core])
    return ndimage.binary_fill_holes(np.isin(lab, keep[keep > 0]))


def his_outline(him, alpha, others):
    """His round body (wings, crest and feet taken off), and the points of
    its outline that meet the air -- not another thing's edge -- to fit to."""
    y, x = np.ogrid[-6:7, -6:7]
    blob = ndimage.binary_opening(him, structure=x * x + y * y <= 36)
    lab, n = ndimage.label(blob)
    if n > 1:
        blob = lab == 1 + int(np.argmax(ndimage.sum(blob, lab, range(1, n + 1))))
    thin = him & ~blob
    edge = blob & ~ndimage.binary_erosion(blob)
    ok = (edge & ndimage.binary_dilation(alpha == 0, iterations=2)
          & ~ndimage.binary_dilation(thin, iterations=3) & ~ndimage.binary_dilation(others, iterations=2))
    ys, xs = np.nonzero(ok)
    return np.stack([xs, ys], 1).astype(float), blob, thin


def fit_outfit(ref_top, P, size=None):
    """The similarity laying the reference drawing's head and shoulders
    (ref_top) on the outline P, both at 3x, and its error; at `size` if
    given. Started from their tops together, at a spread of turns."""
    tree = cKDTree(P)
    dst = P[P[:, 1] < P[:, 1].min() + 40]
    src = ref_top[ref_top[:, 1] < ref_top[:, 1].min() + 40]
    best = None
    for a0 in range(-24, 25, 8):
        for s0 in ([size] if size else [0.92, 1.0, 1.08]):
            M = xmas.compose(xmas.sim(s0, a0, dst.mean(0)), xmas.sim(1, 0, -src.mean(0)))
            for _ in range(50):
                d, idx = tree.query(xmas.apply(M, ref_top))
                keep = d <= np.percentile(d, 85)
                p, q = ref_top[keep], P[idx[keep]]
                M = xmas.umeyama(p, q)
                if size:
                    R = M[:, :2] / xmas.scale_of(M)
                    M = np.hstack([size * R, (q.mean(0) - size * R @ p.mean(0))[:, None]])
            d, _ = tree.query(xmas.apply(M, ref_top))
            rms = float(np.sqrt(np.mean(np.sort(d)[:int(len(d) * .85)] ** 2)))
            if best is None or rms < best[1]:
                best = (M, rms)
    return best


def lay_outfit(rgba, fit, swings, sitting):
    """rgba with the outfit on him. fit: his mask, round body, thin parts,
    the 3x cell's corner O in film px, and M (the reference cell -> that
    cell). Sitting, the sled's side hides what hangs below his knot."""
    him, blob, thin, O, M = fit['him'], fit['blob'], fit['thin'], fit['O'], fit['M']
    H, W = him.shape
    hp = (np.stack(np.nonzero(blob)[::-1], 1) - O) * UP + 1
    img = Image.new('L', (xmas.CELL, xmas.CELL), 0)
    ImageDraw.Draw(img).polygon([tuple(map(float, hp[v])) for v in ConvexHull(hp).vertices], fill=255)
    fr = types.SimpleNamespace(hull=np.asarray(img) > 127)
    # the box it is drawn over: whole film px, inside the cell and the frame
    P = xmas.apply(M, [(150, 30), (430, 170), (120, 250), (400, 430)])
    x0 = max(0, -UP * O[0], int(P[:, 0].min()) // UP * UP - 8 * UP)
    y0 = max(0, -UP * O[1], int(P[:, 1].min()) // UP * UP - 8 * UP)
    x1 = min(xmas.CELL // UP * UP, UP * (W - O[0]), -(-int(P[:, 0].max()) // UP) * UP + 8 * UP)
    y1 = min(xmas.CELL // UP * UP, UP * (H - O[1]), -(-int(P[:, 1].max()) // UP) * UP + 8 * UP)
    prgb, pa, psh = xmas.outfit_layer(fr, xmas.Pose(M, M, swings), (x0, y0, x1 - x0, y1 - y0))
    h, w = pa.shape

    def film_px(v):
        return v.reshape(h // UP, UP, w // UP, UP, *v.shape[2:]).mean(axis=(1, 3))
    prgb, pa, psh = film_px(prgb), film_px(pa), film_px(psh)
    fx, fy = O[0] + x0 // UP, O[1] + y0 // UP
    sl = (slice(fy, fy + pa.shape[0]), slice(fx, fx + pa.shape[1]))
    rows = np.arange(H)[:, None]
    if sitting:
        knot = xmas.apply(M, [xmas.KNOT])[0][1] / UP + O[1]
        hide = ((rgba[:, :, 3] > 0) & ~him & (rows > knot - 6))[sl].astype(np.float32)
        pa = pa * (1 - hide)
        prgb = prgb * (1 - hide[:, :, None])
    out = rgba.astype(np.float32) / 255
    rgb, al = out[:, :, :3], out[:, :, 3]
    # his crest is tucked under the hat
    top = int(np.nonzero(blob.any(axis=1))[0][0])
    al[ndimage.binary_dilation(thin & (rows < top + 3))] = 0
    # the outfit's shadows fall on him, then it goes over him
    soft = np.asarray(Image.fromarray(blob.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(0.4)),
                      np.float32) / 255
    k = (psh * soft[sl] * him[sl])[:, :, None]
    rgb[sl] = rgb[sl] * (1 - k * (1 - xmas.SHADOW_MUL))
    a0 = al[sl]
    prem = prgb + rgb[sl] * a0[:, :, None] * (1 - pa[:, :, None])
    a1 = pa + a0 * (1 - pa)
    rgb[sl] = np.where(a1[:, :, None] > 1e-4, prem / np.maximum(a1[:, :, None], 1e-4), rgb[sl])
    al[sl] = a1
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)


def dress_swifty(shown):
    """The outfit on Swifty in every step he is seen in. shown, in the film's
    order (the stride first, once: it loops): (frame, the rgba to dress, the
    rgba he is found in, its shift in film px). Gives the dressed rgbas."""
    cells, _, _, _ = xmas.load_sheet('blinking')
    ref = xmas.Frame(cells[SPRITE_FRAME])
    ref_top = ref.outline[ref.outline[:, 1] < 300]
    fits = {}
    for f, _, found, _ in shown:
        if f in fits:
            continue
        him = his_mask(found)
        P, blob, thin = his_outline(him, found[:, :, 3], (found[:, :, 3] > 0) & ~him)
        ys, xs = np.nonzero(him)
        O = np.array([int(round((xs.min() + xs.max()) / 2 - CELL / 2 / UP)), int(ys.min()) - 30])
        P = (P - O) * UP + 1
        M, rms = fit_outfit(ref_top, P)
        fits[f] = dict(him=him, blob=blob, thin=thin, O=O, P=P, M=M, rms=rms, again=False)
    size = float(np.median([xmas.scale_of(v['M']) for v in fits.values() if v['rms'] <= FIT_OK]))
    for v in fits.values():
        if v['rms'] > FIT_OK:
            v['M'], v['rms'] = fit_outfit(ref_top, v['P'], size)
            v['again'] = True
    # its loose ends swing with his ride: the stride until it repeats, then on
    track = [[], [], []]
    for f, _, _, shift in shown:
        M, O = fits[f]['M'], fits[f]['O']
        for i, pt in enumerate((xmas.TAIL_A['at'], xmas.TAIL_B['at'], xmas.HAT_HINGE)):
            p = xmas.apply(M, [pt])[0] + (O + (shift, 0)) * UP
            track[i].append((p[0], p[1], xmas.angle_of(M)))
    n, m = len(STRIDE), len(shown)

    def smooth(tr, wrap):
        """[1, 2, 1] / 4 over the frames: the fits' own jitter is no shake."""
        T = np.array(tr, float)
        P = np.vstack([T[-1:], T, T[:1]]) if wrap else np.vstack([T[:1], T, T[-1:]])
        return [tuple(v) for v in (P[:-2] + 2 * P[1:-1] + P[2:]) / 4]
    swings = [[0.0] * 3 for _ in shown]
    for i, spec in enumerate(xmas.LOOSE):
        loop, state = xmas.simulate(smooth(track[i][:n], True), spec, periodic=True)
        on, _ = xmas.simulate(smooth(track[i], False), spec, start=state)
        lim = SWING_MAX[i]
        for j in range(m):
            swings[j][i] = lim * math.tanh(SWING * (loop[j] if j < n else on[j]) / lim)
    # ... and are still on the clean body (the last two steps), as on the
    # sprite's idle that takes over from it
    for j in range(n, m):
        w = float(xmas.smoothstep(m - 2 - SETTLE, m - 2, np.array(float(j))))
        swings[j] = [round(v * (1 - w), 2) for v in swings[j]]
    out, done = [], {}
    for j, (f, rgba, _, _) in enumerate(shown):
        key_ = (f, tuple(swings[j]))
        if key_ not in done:
            done[key_] = lay_outfit(rgba, fits[f], swings[j], f in STRIDE + SLOWING)
        out.append(done[key_])
    print('outfit: fitted to %d frames (at x%.3f where his head turns: %s), worst %.2f px at 3x' % (
        len(fits), size, sorted(f for f, v in fits.items() if v['again']), max(v['rms'] for v in fits.values())))
    print('outfit swings (deg): tail A %+.0f..%+.0f, tail B %+.0f..%+.0f, hat tip %+.0f..%+.0f' % tuple(
        v for i in range(3) for v in (min(s[i] for s in swings), max(s[i] for s in swings))))
    return out


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'source', 'art', 'swiftee-sled.gif')
    frames = frames_of(src)
    if len(frames) < max(TRAIL_TO, CLEAN + 1):
        sys.exit('%s has %d frames; this tool is cut to the 78-frame sled film' % (src, len(frames)))
    H, W = frames[0][0].shape[:2]
    ms = frames[0][1]
    rgbs = [f[0] for f in frames]
    keyed = {}

    def k(f):
        """Frame f cut out, exactly as drawn: for Swifty's own pieces."""
        if f not in keyed:
            keyed[f] = key(rgbs[f])
        return keyed[f]

    def ks(f):
        """Frame f cut out, its snow spray white: for the sled and the snow."""
        if ('s', f) not in keyed:
            keyed[('s', f)] = whiten(k(f), rgbs[f])
        return keyed[('s', f)]

    rest, place = placements(rgbs)

    def nudge(f):
        """How far frame f's sled is from its place at rest (0 at rest)."""
        if f not in place:
            return 0.0
        d = place[f][0] - rest
        return d if abs(d) >= 0.75 else 0.0

    pieces = []            # [rgba, extra dx]: each becomes one cel
    index = {}

    def piece(name, rgba, shift=0.0):
        if name not in index:
            if bbox(rgba[:, :, 3], 1) is None:
                index[name] = -1
            else:
                index[name] = len(pieces)
                pieces.append((rgba, shift))
        return index[name]

    sled, snow = [], []

    # the ride in: three strides, then the slowing to a stand
    for f in STRIDE * STRIDES_IN + SLOWING:
        sled.append(piece(('whole', f), ks(f), -nudge(f)))
        snow.append(-1)
    arrive = len(STRIDE) * STRIDES_IN + SLOWING.index(AT_REST)

    # the hop, the sled at a stand
    for f in HOP:
        sled.append(piece(('whole', f), ks(f), -nudge(f)))
        snow.append(-1)

    # landed: Swifty on his snow, the sled on its own (and setting off).
    # From the puff on, he is never shown with it over him (pale rings on
    # him read as holes on the game's snow): his body is a clean one, the
    # puff kept where it is clear of him, behind him; and from SETTLED the
    # sprite stands there instead
    def ground(f):
        return only(k(f), columns(k(f), hi=SPLIT))
    landed = biggest(ground(CLEAN))
    body = bbox(landed[:, :, 3], 128)

    def round_him(f, him):
        """The frame's own snow, clear of him: only what is white or pale
        grey (the puff, the spray) -- not its dark shading, which is a dark
        speck on the game's snow, nor any edge of the frame's own Swifty."""
        clear = ndimage.binary_dilation(him[:, :, 3] > 0, iterations=2)
        snowy = only(ks(f), columns(ks(f), hi=SPLIT))
        rgb = snowy[:, :, :3].astype(int)
        pale = (rgb.min(axis=2) >= 120) & (rgb.max(axis=2) - rgb.min(axis=2) <= 60)
        return only(snowy, pale & ~clear)

    leave = handoff = None
    for f in LANDED + LEAVING:
        if f == GO:
            leave = len(sled)
        if f == SETTLED:
            handoff = len(sled)
        back = int(round(place[f][0])) - SPRAY
        sled.append(piece(('sled', f), only(ks(f), columns(ks(f), lo=max(SPLIT, back))), -nudge(f)))
        if f in PUFF:
            snow.append(piece(('snow', f), over(round_him(f, landed), landed)))
        elif f >= SETTLED:
            snow.append(piece(('snow', f), round_him(f, landed)))
        else:
            snow.append(piece(('snow', f), ground(f)))

    # the run-off: the empty sled hitched to the stride, from the stride's
    # pose that follows the last leaving frame's
    last = LEAVING[-1]
    def deer(f):
        return moved(ks(f), int(round(rest - place[f][0])))
    tail = deer(last)
    look = split_at(tail, rest + 140, rest + 140)
    miss = [np.abs(deer(g)[look].astype(float) - tail[look].astype(float)).mean() for g in STRIDE]
    first = (int(np.argmin(miss)) + 1) % len(STRIDE)
    loop = len(sled)
    for n in range(len(STRIDE)):
        g = STRIDE[(first + n) % len(STRIDE)]
        e = EMPTY[n % len(EMPTY)]
        reindeer = only(deer(g), split_at(k(g), rest + DEER_FROM[0], rest + DEER_FROM[1]))
        empty = moved(ks(e), int(round(rest - place[e][0])), place[g][1] - place[e][1])
        empty = only(empty, ~split_at(empty, rest + SLED_TO[0], rest + SLED_TO[1])
                     & columns(empty, lo=rest - SPRAY))
        sled.append(piece(('run', n), over(reindeer, empty)))
    for f in range(LEAVING[-1] + 1, TRAIL_TO):
        snow.append(piece(('snow', f), round_him(f, landed)))
    while snow and snow[-1] < 0:
        snow.pop()

    # Swifty in his Christmas scarf and Santa hat, wherever he is seen: on
    # the sled, hopping out, landing, and on his clean body under the puff
    if OUTFIT:
        steps = [(('whole', f), f, ks(f), k(f), -nudge(f)) for f in STRIDE + SLOWING + HOP]
        steps += [(('snow', f), f, ground(f), ground(f), 0.0) for f in LANDED if f < PUFF[0]]
        steps += [(('snow', f), CLEAN, landed, landed, 0.0) for f in PUFF]
        for (name, _, _, _, _), rgba in zip(steps, dress_swifty([s[1:] for s in steps])):
            if name[0] == 'snow' and name[1] in PUFF:
                rgba = over(round_him(name[1], landed), rgba)
            i = index[name]
            pieces[i] = (rgba, pieces[i][1])

    # crop and pack every piece
    crops = []
    for rgba, shift in pieces:
        x0, y0, x1, y1 = bbox(rgba[:, :, 3], 1)
        crops.append((rgba[y0:y1, x0:x1], x0 + shift, y0))
    spot, heights = pack([(c.shape[1], c.shape[0]) for c, _, _ in crops])
    os.makedirs(OUT_DIR, exist_ok=True)
    for name in os.listdir(OUT_DIR):
        if name.startswith('sled-') and name.endswith('.webp'):
            os.remove(os.path.join(OUT_DIR, name))
    pages = [Image.new('RGBA', (PAGE, h), (0, 0, 0, 0)) for h in heights]
    cels = []
    for (crop, dx, dy), (p, x, y) in zip(crops, spot):
        pages[p].paste(Image.fromarray(np.ascontiguousarray(crop)), (x, y))
        cels.append([p, x, y, crop.shape[1], crop.shape[0], round(float(dx), 2), int(dy)])
    names = []
    for i, page in enumerate(pages):
        used = page.getbbox() or (0, 0, 1, 1)
        page = page.crop((0, 0, min(PAGE, used[2] + PAD), page.size[1]))
        name = 'sled-%d.webp' % i
        page.save(os.path.join(OUT_DIR, name), 'WEBP', quality=90, alpha_quality=100, method=6)
        names.append('assets/images/intro/' + name)

    # the sled's pull away: d = pull * s^2, fitted to the GIF's own start
    t = np.array([(f - GO) * ms / 1000.0 for f in range(GO, LEAVING[-1] + 1)])
    d = np.array([place[f][0] - rest for f in range(GO, LEAVING[-1] + 1)])
    pull = float((d * t ** 2).sum() / (t ** 4).sum())

    def reach(steps, side):
        xs = [cels[c][5] + (cels[c][3] if side > 0 else 0) for c in steps if c >= 0]
        return max(xs) if side > 0 else min(xs)

    data = {
        'w': W, 'h': H, 'ms': ms,
        'pages': names,
        'cels': cels,
        'sled': sled,
        'snow': snow,
        'loop': loop,
        'arrive': arrive,
        'leave': leave,
        'pull': round(pull, 1),
        'handoff': handoff,
        'rest': {'back': round(reach(sled[leave:], -1), 2), 'front': round(reach(sled[:arrive], 1), 2)},
        'mid': round((body[0] + body[2]) / 2, 2),
        'swifty': swifty_cell(landed),
    }
    with open(JS_PATH, 'w', encoding='utf-8') as f:
        f.write('/* Swifty\'s sled film, taken apart. Generated by tools/build_intro.py\n'
                ' * from swiftee-sled.gif -- do not edit by hand; run the tool again.\n'
                ' * cels: [page, sx, sy, w, h, dx, dy] -- a crop of an atlas page, drawn\n'
                ' * at (dx, dy) in the film\'s px (a sled cel: with the sled at rest).\n'
                ' * sled / snow: the two layers\' cel for each step of ms (-1: none);\n'
                ' * the rest is explained at the top of tools/build_intro.py. */\n')
        f.write('window.SledFilm = ')
        json.dump(data, f, separators=(',', ':'))
        f.write(';\n')

    kb = sum(os.path.getsize(os.path.join(ROOT, n)) for n in names) / 1024
    print('%d cels on %d page(s) %s, %.0f KB' % (len(cels), len(pages), [p.size for p in pages], kb))
    print('steps: in %d (at a stand on %d), sets off on %d, Swifty handed over on %d, '
          'run-off loops from %d to %d' % (arrive, arrive, leave, handoff, loop, len(sled)))
    print('pull %.0f px/s^2, rest %s, mid %s' % (pull, data['rest'], data['mid']))
    print('sled place:', ', '.join('%d:%.1f/%+d' % (f, place[f][0], place[f][1]) for f in sorted(place)))
    print('run-off starts on stride frame %d; swifty %s' % (STRIDE[first], data['swifty']))


if __name__ == '__main__':
    main()
