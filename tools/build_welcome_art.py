#!/usr/bin/env python3
"""Cut the welcome page's pieces out of its two sprite sheets.

    python3 tools/build_welcome_art.py [SCENE_SHEET] [UI_SHEET]

    SCENE_SHEET  default: source/art/scene-sheet.png  the winter scene in layers (sky,
                                          stars, clouds, mountains, tree line,
                                          snow, Christmas tree, house)
    UI_SHEET     default: source/art/ui-sheet.png  the title sign and the Play button

Each piece the page uses is cropped to its own transparent WebP in

    assets/images/welcome/<name>.webp

so js/welcome.js can bring each one in from outside the screen. The sky is a
CSS gradient (css/welcome.css) and the stars are drawn by js/sky.js, so
neither is cut.

The scene sheet's cut-outs carry a soft haze round every piece (alpha 10 to
100) and pale, rainbow-tinged colour where the haze is. So for that sheet the
alpha is re-ranged (HAZE..SOLID -> 0..255), which leaves a clean one-pixel
anti-aliased edge, and every edge pixel takes the colour of the nearest solid
pixel, which removes the fringe. The UI sheet's cut-outs are clean already;
they get the same de-fringe and their near-opaque alpha is made opaque.

Needs Python 3 with Pillow (WebP support), numpy and scipy. Its output is
committed, so the game never needs this to play.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'images', 'welcome')

# scene sheet: name -> box (x0, y0, x1, y1) in the sheet's own pixels,
# a little wider than the piece so the haze can be measured and dropped
SCENE = {
    'cloud-a':   (884, 236, 1230, 356),
    'cloud-b':   (1310, 226, 1752, 360),
    'mountains': (24, 420, 1418, 550),
    'treeline':  (20, 556, 1425, 690),
    'snow':      (19, 690, 1425, 866),
    'xmas-tree': (1470, 356, 1690, 600),
    'house':     (1466, 585, 1752, 848),
}

# ui sheet: name -> box
UI = {
    'sign':   (40, 18, 1366, 524),
    'play':   (1350, 106, 1740, 508),
}

HAZE, SOLID = 100, 235     # scene sheet: alpha below HAZE is haze, above SOLID solid
QUALITY = 90


def defringe(rgb, core):
    """Give every non-core pixel the colour of the nearest core pixel."""
    if core.all() or not core.any():
        return rgb
    _, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    return rgb[iy, ix]


def trim(img, pad=2):
    """Crop to the opaque part, keeping a little transparent margin."""
    a = np.asarray(img)[..., 3]
    ys, xs = np.nonzero(a > 0)
    x0, x1 = max(0, xs.min() - pad), min(img.width, xs.max() + 1 + pad)
    y0, y1 = max(0, ys.min() - pad), min(img.height, ys.max() + 1 + pad)
    return img.crop((x0, y0, x1, y1))


def cut(sheet, box, scene):
    px = np.asarray(sheet.crop(box).convert('RGBA')).astype(np.float32)
    rgb, a = px[..., :3], px[..., 3]
    if scene:
        alpha = np.clip((a - HAZE) / (SOLID - HAZE), 0, 1)
        core = a >= SOLID
    else:
        alpha = np.clip(a / 250.0, 0, 1)
        core = a >= 250
    # keep only the piece itself, the biggest solid shape in the box (and its
    # anti-aliased rim): no specks of haze, no sliver of a neighbouring piece
    lab, n = ndimage.label(alpha > 0.5)
    if n > 1:
        sizes = ndimage.sum(np.ones_like(alpha), lab, range(1, n + 1))
        keep = lab == (1 + int(np.argmax(sizes)))
        keep = ndimage.binary_dilation(keep, iterations=2)
        alpha = alpha * keep
        core = core & keep
    rgb = defringe(rgb, core)
    out = np.dstack([rgb, alpha * 255]).round().clip(0, 255).astype(np.uint8)
    return trim(Image.fromarray(out))


def main():
    scene_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'source', 'art', 'scene-sheet.png')
    ui_path = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'source', 'art', 'ui-sheet.png')
    os.makedirs(OUT_DIR, exist_ok=True)
    jobs = [(Image.open(scene_path), SCENE, True), (Image.open(ui_path), UI, False)]
    for sheet, pieces, scene in jobs:
        for name, box in pieces.items():
            img = cut(sheet, box, scene)
            path = os.path.join(OUT_DIR, name + '.webp')
            img.save(path, 'WEBP', quality=QUALITY, alpha_quality=100, method=6)
            print('%-10s %4d x %-4d %6.1f KB' % (name, img.width, img.height, os.path.getsize(path) / 1024))


if __name__ == '__main__':
    main()
