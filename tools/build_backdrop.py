#!/usr/bin/env python3
"""Cut the winter backdrop's layers out of the art sheet.

    python3 tools/build_backdrop.py [path/to/sheet.png]

The sheet (default: source/art/scene-sheet.png) is one transparent PNG
holding every piece of the scene drawn apart: the sky, the stars, two
clouds, the mountains, the row of pines, the snow, the Christmas tree and
the house. This script lifts each piece out, cleans it and writes it to
assets/images/backdrop/<name>.webp, where css/backdrop.css lays it out and
js/backdrop.js moves it.

Cleaning, for every piece:
  - only the piece itself is kept: the sheet's pieces sit close together, so
    its solid core is found by connected parts and everything else in its
    box (a neighbour's edge, stray specks) is dropped;
  - the faint haze the cut-out left round it (alpha 5-40, enough to show as
    a pale box over the sky) is levelled away, keeping the soft edge;
  - the house loses the smoke drawn over its chimney: js/backdrop.js puffs
    real smoke out of it.

The sky and the stars are not cut: the sky is a CSS gradient sampled from
the finished picture, and the stars are drawn and twinkled by js/sky.js.

The cuts come out at the sheet's own small size, which looks soft on a
large or Retina screen: after cutting, run tools/upscale_art.py once over
assets/images/backdrop/*.webp (the committed layers have been, at 3x).

Its output is committed, so the game never needs it to play.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'images', 'backdrop')

# name: (box x0, y0, x1, y1 on the sheet, alpha levels lo-hi, extra rows kept)
#   box     where the piece's solid core lies; its parts are found inside it
#   lo, hi  alpha below lo is haze and goes; above hi is solid
#   rows    pieces that touch a neighbour on the sheet keep only their own
#           band of rows: the mountains start below the sky's lower edge,
#           and the pines and the snow meet
PIECES = {
    'mountains': ((20, 423, 1420, 552), 40, 230, (423, 552)),
    'pines':     ((18, 560, 1428, 708), 40, 225, (560, 708)),
    'snow':      ((18, 700, 1428, 868), 90, 235, (700, 868)),
    'tree':      ((1470, 360, 1690, 600), 22, 210, None),
    'house':     ((1470, 590, 1750, 845), 22, 210, None),
    'cloud-1':   ((885, 245, 1230, 352), 48, 235, None),
    'cloud-2':   ((1312, 236, 1752, 356), 48, 235, None),
}

CORE = 64          # alpha that counts as a piece's solid core
REACH = 6          # px of soft edge kept round the core
QUALITY = 88       # WebP quality

# The two tall pines at the row's right end, cut again on their own: the
# scene stands them at both edges of the picture (one mirrored), beyond the
# row's ends, behind the house and the Christmas tree. Sheet x where the cut
# starts, and the px it fades in over (it is hidden behind the house anyway).
EDGE_FROM = 1288
EDGE_FADE = 10


def chimney_smoke_away(alpha):
    """Clear the drawn smoke above the house's chimney cap (sheet px). The
    cap's top edge is at y 664-666; above it, in the chimney's columns, there
    is only smoke. A short ramp keeps the cap's top edge soft."""
    x0, x1 = 1596, 1712
    alpha[:662, x0:x1] = 0
    for y, cap in ((662, 20), (663, 60), (664, 140), (665, 215)):
        alpha[y, x0:x1] = np.minimum(alpha[y, x0:x1], cap)


def cut(sheet, name, box, lo, hi, rows):
    rgba = sheet.copy()
    alpha = rgba[..., 3].astype(np.float32)
    if name == 'house':
        chimney_smoke_away(alpha)

    if rows:
        keep = np.zeros_like(alpha, bool)
        keep[rows[0]:rows[1], :] = True
        alpha[~keep] = 0

    # the piece's own solid parts: those whose centre is inside its box
    x0, y0, x1, y1 = box
    labels, n = ndimage.label(alpha >= CORE, structure=np.ones((3, 3)))
    core = np.zeros(alpha.shape, bool)
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        if sl is None:
            continue
        cy = (sl[0].start + sl[0].stop) / 2
        cx = (sl[1].start + sl[1].stop) / 2
        size = (sl[0].stop - sl[0].start) * (sl[1].stop - sl[1].start)
        if x0 <= cx <= x1 and y0 <= cy <= y1 and size > 60:
            core |= labels == i
    reach = ndimage.binary_dilation(core, iterations=REACH)
    feather = ndimage.gaussian_filter(reach.astype(np.float32), 1.2)

    a = np.clip((alpha - lo) / float(hi - lo), 0, 1) * feather
    a[a < 1.0 / 255] = 0

    ys, xs = np.nonzero(a)
    bx0, bx1 = xs.min(), xs.max() + 1
    by0, by1 = ys.min(), ys.max() + 1
    out = rgba[by0:by1, bx0:bx1].copy()
    out[..., 3] = np.round(a[by0:by1, bx0:bx1] * 255).astype(np.uint8)
    out[out[..., 3] == 0, :3] = 0              # no colour hiding under clear pixels
    return out, (int(bx0), int(by0), int(bx1), int(by1))


def edge_pines(pines, at):
    """The row's two right-end pines, the cut's left side faded in."""
    x = EDGE_FROM - at[0]
    out = pines[:, x:].copy()
    ramp = np.clip(np.arange(out.shape[1]) / float(EDGE_FADE), 0, 1)
    out[..., 3] = np.round(out[..., 3] * ramp[None, :]).astype(np.uint8)
    return out, (EDGE_FROM, at[1], at[2], at[3])


def save(name, piece, at):
    path = os.path.join(OUT_DIR, name + '.webp')
    Image.fromarray(piece).save(path, 'WEBP', quality=QUALITY, method=6)
    print('%-10s sheet box %4d,%4d - %4d,%4d  (%d x %d)  %6.1f KB' % (
        name, at[0], at[1], at[2], at[3], at[2] - at[0], at[3] - at[1],
        os.path.getsize(path) / 1024.0))


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'source', 'art', 'scene-sheet.png')
    sheet = np.array(Image.open(src).convert('RGBA'))
    os.makedirs(OUT_DIR, exist_ok=True)
    print('sheet', src, sheet.shape[1], 'x', sheet.shape[0])
    for name, (box, lo, hi, rows) in PIECES.items():
        piece, at = cut(sheet, name, box, lo, hi, rows)
        save(name, piece, at)
        if name == 'pines':
            save('pines-edge', *edge_pines(piece, at))


if __name__ == '__main__':
    main()
