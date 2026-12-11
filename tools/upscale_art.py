#!/usr/bin/env python3
"""Upscale painted layers so they stay sharp on large and high-DPI screens.

    python tools/upscale_art.py --model RealESRGAN_x4plus_anime_6B.pth \
        [--scale 3] assets/images/backdrop/*.webp

The art sheets the layers are cut from are small (source/art/scene-sheet.png
is 1774 px wide), so a cut layer is about one pixel per pixel of the 1672 px
design. On a Retina window the scene is drawn 1.7-2.3x that size, and the
browser's stretch makes the pines, mountains, tree and house soft. This tool
redraws each layer at 4x with Real-ESRGAN (the anime-art model, which keeps
flat colour and clean outlines), then brings it down to --scale x its
present size with a Lanczos filter, and writes it back in place (WebP).

Transparency: the colour hidden under a layer's see-through pixels is
filled first from the nearest visible pixel, so no dark fringe is drawn
into the soft edge; the alpha is upscaled by the same model (as grey) and
put back.

Run it once on fresh cuts (tools/build_backdrop.py writes them small): each
run multiplies the size again. The CSS places every layer in percentages,
so its pixel size never moves anything.

Build-time only, like the other tools: the game never needs it to play, and
its output is committed. Needs: torch, numpy, pillow, scipy, and the model's
weights (RealESRGAN_x4plus_anime_6B.pth, BSD-3-Clause, from the Real-ESRGAN
project's v0.2.2.4 release), passed with --model. Uses Apple's GPU (MPS)
when there is one, else the CPU.
"""
import argparse
import os
import sys

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from PIL import Image
from scipy import ndimage

QUALITY = 90        # WebP quality of the written layers


# ---- the network (RRDBNet, as Real-ESRGAN's anime 6-block model has it) ----
class DenseBlock(nn.Module):
    def __init__(self, nf=64, gc=32):
        super().__init__()
        self.conv1 = nn.Conv2d(nf, gc, 3, 1, 1)
        self.conv2 = nn.Conv2d(nf + gc, gc, 3, 1, 1)
        self.conv3 = nn.Conv2d(nf + 2 * gc, gc, 3, 1, 1)
        self.conv4 = nn.Conv2d(nf + 3 * gc, gc, 3, 1, 1)
        self.conv5 = nn.Conv2d(nf + 4 * gc, nf, 3, 1, 1)
        self.lrelu = nn.LeakyReLU(0.2, inplace=True)

    def forward(self, x):
        x1 = self.lrelu(self.conv1(x))
        x2 = self.lrelu(self.conv2(torch.cat((x, x1), 1)))
        x3 = self.lrelu(self.conv3(torch.cat((x, x1, x2), 1)))
        x4 = self.lrelu(self.conv4(torch.cat((x, x1, x2, x3), 1)))
        x5 = self.conv5(torch.cat((x, x1, x2, x3, x4), 1))
        return x5 * 0.2 + x


class RRDB(nn.Module):
    def __init__(self, nf, gc=32):
        super().__init__()
        self.rdb1 = DenseBlock(nf, gc)
        self.rdb2 = DenseBlock(nf, gc)
        self.rdb3 = DenseBlock(nf, gc)

    def forward(self, x):
        return self.rdb3(self.rdb2(self.rdb1(x))) * 0.2 + x


class RRDBNet(nn.Module):
    def __init__(self, nf=64, blocks=6, gc=32):
        super().__init__()
        self.conv_first = nn.Conv2d(3, nf, 3, 1, 1)
        self.body = nn.Sequential(*[RRDB(nf, gc) for _ in range(blocks)])
        self.conv_body = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_up1 = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_up2 = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_hr = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_last = nn.Conv2d(nf, 3, 3, 1, 1)
        self.lrelu = nn.LeakyReLU(0.2, inplace=True)

    def forward(self, x):
        feat = self.conv_first(x)
        feat = feat + self.conv_body(self.body(feat))
        feat = self.lrelu(self.conv_up1(F.interpolate(feat, scale_factor=2, mode='nearest')))
        feat = self.lrelu(self.conv_up2(F.interpolate(feat, scale_factor=2, mode='nearest')))
        return self.conv_last(self.lrelu(self.conv_hr(feat)))


def load(model_path, device):
    net = RRDBNet()
    state = torch.load(model_path, map_location='cpu')
    net.load_state_dict(state.get('params_ema', state.get('params', state)), strict=True)
    return net.eval().to(device)


PAD = 10            # px of reflected border round the picture while it is redrawn


@torch.no_grad()
def redraw(net, rgb, device):
    """rgb: H x W x 3 float 0-1 -> 4H x 4W x 3."""
    t = torch.from_numpy(np.ascontiguousarray(rgb.transpose(2, 0, 1)))[None].float().to(device)
    t = F.pad(t, (PAD, PAD, PAD, PAD), mode='reflect')
    out = net(t)[0, :, 4 * PAD:-4 * PAD, 4 * PAD:-4 * PAD]
    return out.clamp(0, 1).cpu().numpy().transpose(1, 2, 0)


def bleed(rgb, alpha):
    """The colour under see-through pixels, filled from the nearest visible one."""
    seen = alpha > 8
    if seen.all() or not seen.any():
        return rgb
    _, (iy, ix) = ndimage.distance_transform_edt(~seen, return_indices=True)
    return rgb[iy, ix]


def upscale(net, path, scale, device):
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    a = np.asarray(im).astype(np.float32)
    rgb, alpha = a[..., :3], a[..., 3]
    rgb = bleed(rgb, alpha)
    big_rgb = redraw(net, rgb / 255.0, device)
    big_a = redraw(net, np.repeat(alpha[..., None] / 255.0, 3, axis=2), device).mean(axis=2)
    big = np.dstack([big_rgb, big_a]) * 255.0
    big = Image.fromarray(np.clip(big + 0.5, 0, 255).astype(np.uint8))   # H x W x 4: RGBA
    size = (round(w * scale), round(h * scale))
    if size != big.size:
        big = big.resize(size, Image.LANCZOS)
    big.save(path, 'WEBP', quality=QUALITY, method=6)
    return (w, h), size


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--model', required=True, help='RealESRGAN_x4plus_anime_6B.pth')
    ap.add_argument('--scale', type=float, default=3.0, help='final size, x the present one (max 4)')
    ap.add_argument('files', nargs='+')
    args = ap.parse_args()
    if not 1 < args.scale <= 4:
        sys.exit('--scale must be above 1 and at most 4')
    device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    net = load(args.model, device)
    for f in args.files:
        before = os.path.getsize(f)
        (w, h), (W, H) = upscale(net, f, args.scale, device)
        print(f'{os.path.relpath(f)}: {w}x{h} -> {W}x{H}, {before // 1024} -> {os.path.getsize(f) // 1024} KB')


if __name__ == '__main__':
    main()
