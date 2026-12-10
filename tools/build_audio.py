#!/usr/bin/env python3
"""Build every sound effect and the background music of the game.

    python3 tools/build_audio.py              # everything
    python3 tools/build_audio.py sfx          # the sound effects only
    python3 tools/build_audio.py music        # the music only
    python3 tools/build_audio.py sfx tap-1 snip   # just these
    python3 tools/build_audio.py --wav DIR    # also keep a .wav of each in DIR

Nothing is recorded or downloaded: every sound is synthesized here from
models of the real thing (tools/audiolib/sfx.py, music.py) and written as
WebM/Opus -- the game's audio format -- into

    assets/audio/sfx/<name>.webm
    assets/audio/music/<name>.webm

Needs Python 3 with numpy and scipy, and macOS's own `afconvert` for the
Opus encoder (tools/audiolib/webm.py puts its packets into WebM). Its
output is committed, so the game never needs this to play.

Levels: every effect is set to the same loudness (the loudest 50 ms,
K-weighted, at SFX_LOUDNESS dB), so js/sound.js can balance them with plain
volumes; the loops and the music are set by their average instead.
"""
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from audiolib import dsp, webm  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SFX_DIR = os.path.join(ROOT, 'assets', 'audio', 'sfx')
MUSIC_DIR = os.path.join(ROOT, 'assets', 'audio', 'music')

SFX_LOUDNESS = -15.0        # dB, loudest 50 ms, K-weighted
LOOP_LOUDNESS = -21.0       # dB, average, K-weighted
SFX_BITRATE = 64000
MUSIC_BITRATE = 96000


def k_rms_db(x):
    m = x.mean(axis=1) if x.ndim == 2 else x
    k = dsp.k_weight(m)
    return 10 * np.log10(np.mean(k ** 2) + 1e-20)


def finish_effect(x, kind, name):
    x = dsp.stereo(np.asarray(x, dtype=np.float64))
    if not np.all(np.isfinite(x)) or len(x) < dsp.n_of(0.02):
        raise ValueError('%s: the recipe made no usable sound' % name)
    if kind == 'loop':
        # filtered as the circle it is, so the seam stays seamless
        n = len(x)
        x = dsp.hp(np.concatenate([x, x, x]), 25.0)[n:2 * n]
        x = x * 10 ** ((LOOP_LOUDNESS - k_rms_db(x)) / 20.0)
        return dsp.soft_limit(x, -1.0)
    x = dsp.hp(x, 25.0)                     # no offset, no sub-audio rumble
    x = dsp.trim_tail(x, -50.0, 0.02)
    x = dsp.fade(x, 0.0015, min(0.25, len(x) / dsp.SR * 0.25))
    x = x * 10 ** ((SFX_LOUDNESS - dsp.loudness_peak_db(x)) / 20.0)
    return dsp.soft_limit(x, -1.0)


def write_wav(path, x):
    from scipy.io import wavfile
    wavfile.write(path, dsp.SR, np.clip(np.round(x * 32767), -32768, 32767).astype(np.int16))


def build_sfx(names, wav_dir):
    from audiolib import sfx
    os.makedirs(SFX_DIR, exist_ok=True)
    todo = names or sorted(sfx.SOUNDS)
    total = 0
    for name in todo:
        if name not in sfx.SOUNDS:
            print('  ? no sound called %s' % name)
            continue
        recipe, kind = sfx.SOUNDS[name]
        t0 = time.time()
        x = finish_effect(recipe(dsp.rng_for(name)), kind, name)
        out = os.path.join(SFX_DIR, name + '.webm')
        size = webm.encode(x, out, SFX_BITRATE)
        total += size
        if wav_dir:
            write_wav(os.path.join(wav_dir, name + '.wav'), x)
        print('  sfx  %-14s %5.2fs %6.1f KB  peak %5.1f dB  (%.1fs)' % (
            name, len(x) / dsp.SR, size / 1024.0, 20 * np.log10(np.max(np.abs(x)) + 1e-12), time.time() - t0))
    print('  %d effects, %.0f KB' % (len(todo), total / 1024.0))


def build_music(names, wav_dir):
    from audiolib import music
    os.makedirs(MUSIC_DIR, exist_ok=True)
    for name, render in music.TRACKS.items():
        if names and name not in names:
            continue
        t0 = time.time()
        x = render()
        out = os.path.join(MUSIC_DIR, name + '.webm')
        size = webm.encode(x, out, MUSIC_BITRATE)
        if wav_dir:
            write_wav(os.path.join(wav_dir, name + '.wav'), x)
        print('  music %-14s %5.1fs %6.0f KB  avg %5.1f dB  peak %5.1f dB  (%.0fs)' % (
            name, len(x) / dsp.SR, size / 1024.0, k_rms_db(x), 20 * np.log10(np.max(np.abs(x)) + 1e-12),
            time.time() - t0))


def main(argv):
    wav_dir = None
    if '--wav' in argv:
        i = argv.index('--wav')
        wav_dir = argv[i + 1]
        os.makedirs(wav_dir, exist_ok=True)
        argv = argv[:i] + argv[i + 2:]
    what = argv[0] if argv and argv[0] in ('sfx', 'music') else None
    names = argv[1:] if what else argv
    if what in (None, 'sfx'):
        build_sfx(names if what == 'sfx' else [], wav_dir)
    if what in (None, 'music'):
        build_music(names if what == 'music' else [], wav_dir)


if __name__ == '__main__':
    main(sys.argv[1:])
