#!/usr/bin/env python3
"""Cut the faded Christmas trees (and the snow hills they stand behind) out of
the old board picture, for the foot of the panel.

    python3 tools/build_panel_art.py

    in   source/art/board.png             the old board: gold frame, holly,
                                          snowflakes, and the trees and hills
                                          along the cream panel's foot
    out  assets/images/panel/trees.webp   the trees and hills alone, on clear

The panel is drawn in css/style.css (.board__panel) and lays this picture
along the foot of its cream, full width, where the old board had it. The
picture is the cream panel's foot band, x 68..1601 and y 600..873 of the old
board (1533 x 273 px), so it lines up with the panel's cream exactly.

The trees and hills are one peach on the cream, so each pixel is keyed as
that peach at some strength: how far the pixel has moved from the cream
toward the tree colour. A hill comes out as the same peach, fainter. The
snowflake above the right-hand trees is left out: it is the only shape in the
band that does not reach down to the hills. The old board's inner shading
runs along the cream's edges; the band is read from inside it, and its last
clean column and row are run out to the edges.

Needs Python 3 with Pillow (WebP support), numpy and scipy. Its output is
committed, so the game never needs this to play.
"""
import os

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source', 'art', 'board.png')
OUT = os.path.join(ROOT, 'assets', 'images', 'panel', 'trees.webp')

LEFT, RIGHT, TOP, FOOT = 68, 1601, 600, 873   # the band, in the old board's pixels
SAFE = (92, 1580, 864)       # read inside the inner shading: from x, to x, down to y
FAINT = 0.06                 # weaker than this is the cream's own grain: clear
SOLID = 0.25                 # a hill (about 0.4) or a tree (1): the old board's
                             # edge shading (under 0.25) is neither
REACH = 24                   # a shape must come this near the band's foot to stay
HILLS_FROM = 805             # below the trees' feet: only the hills, down here
CORNER = (130, 1540)         # clean columns, just in from the inner corners


def main():
    rgb = np.asarray(Image.open(SRC).convert('RGB'), dtype=float)
    band = rgb[TOP:SAFE[2], SAFE[0]:SAFE[1]]

    # the cream: the band's top rows, the trees' tops are below them
    cream = np.median(band[:40].reshape(-1, 3), axis=0)
    # the trees' peach: the strongest tenth of the band's pixels
    far = np.sqrt(((band - cream) ** 2).sum(axis=2))
    peach = np.median(band[far >= np.percentile(far, 99)].reshape(-1, 3), axis=0)

    toward = peach - cream
    alpha = ((band - cream) * toward).sum(axis=2) / (toward ** 2).sum()
    alpha = np.clip(alpha, 0.0, 1.0)
    alpha[alpha < FAINT] = 0.0

    # keep only the shapes that come down to the hills (drops the snowflake),
    # and their own soft edges: the cream's faint grain elsewhere goes
    shapes, n = ndimage.label(alpha > SOLID)
    keep = np.zeros(n + 1, dtype=bool)
    keep[np.unique(shapes[-REACH:])] = True
    keep[0] = False
    core = keep[shapes] & (shapes > 0)
    alpha[~ndimage.binary_dilation(core, iterations=3)] = 0.0

    # run the last clean column and row out to the band's edges
    alpha = np.pad(alpha, ((0, FOOT - SAFE[2]), (SAFE[0] - LEFT, RIGHT - SAFE[1])), mode='edge')

    # the old board's rounded inner corners cut into the band's two bottom
    # corners: below the trees' feet, the hills there are run out sideways
    # from a clean column instead
    low = HILLS_FROM - TOP
    l, r = CORNER[0] - LEFT, CORNER[1] - LEFT
    alpha[low:, :l] = alpha[low:, l:l + 1]
    alpha[low:, r:] = alpha[low:, r - 1:r]

    h, w = alpha.shape
    out = np.empty((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.round(peach).astype(np.uint8)
    out[:, :, 3] = np.round(alpha * 255).astype(np.uint8)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    Image.fromarray(out, 'RGBA').save(OUT, 'WEBP', lossless=True, method=6)
    print('cream', np.round(cream).astype(int), 'peach', np.round(peach).astype(int))
    print('%s  %d x %d  %.1f KB' % (os.path.relpath(OUT, ROOT), w, h, os.path.getsize(OUT) / 1024))


if __name__ == '__main__':
    main()
