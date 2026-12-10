"""music.py -- the background music: one gentle loop under the whole lesson.

'Snowfall' is a winter lullaby in D major at 80 beats a minute: 32 bars
(96 s) that run straight back into their own beginning. A felt piano
rocks in broken chords, a celesta sings the tune, a few strings hold the
harmony, a double bass is plucked on the strong beats, sleigh bells shake
at the turn of each half, and the snowy night's wind blows faintly
outside. The middle eight hands the tune to the piano for a change of
colour.

It stays out of the voice's way on purpose: the tune is sparse and the
accompaniment soft and dark, and the game lowers it whenever anyone
speaks. The sound effects are in the same key, so nothing the game plays
over it clashes with it.

Every instrument is the same physical model the effects use
(instruments.py); nothing is sampled or downloaded.
"""
import numpy as np

from . import dsp
from . import instruments as ins
from .dsp import SR, n_of, midi

BPM = 80.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT
BARS = 32
LOOP = BARS * BAR                 # 96 s
TAIL = 6.0                        # played past the end, then folded onto the start

# chord -> (bass note, the four notes the piano breaks it into)
CHORDS = {
    'D':     (50, (57, 62, 66, 69)),
    'Bm7':   (47, (57, 62, 66, 71)),
    'Gmaj7': (43, (59, 62, 66, 71)),
    'Asus4': (45, (57, 62, 64, 69)),
    'A':     (45, (57, 61, 64, 69)),
    'F#m7':  (42, (57, 61, 64, 66)),
    'Em7':   (40, (55, 59, 62, 67)),
    'A7':    (45, (55, 61, 64, 69)),
    'Bm':    (47, (54, 59, 62, 66)),
    'Dmaj7': (50, (57, 61, 66, 69)),
    'D7':    (50, (57, 60, 66, 69)),
    'Gm6':   (43, (58, 62, 64, 67)),
    'D/F#':  (42, (57, 62, 66, 69)),
}

# one entry a bar; two names share the bar half and half
PROGRESSION = [
    'D', 'Bm7', 'Gmaj7', 'Asus4 A', 'D', 'F#m7', 'Gmaj7', 'Asus4 A',          # A
    'D', 'Bm7', 'Em7', 'A7', 'Bm', 'Gmaj7', 'Em7', 'Asus4 A',                 # A'
    'Gmaj7', 'A', 'F#m7', 'Bm7', 'Em7', 'A', 'Dmaj7', 'D7',                   # B
    'Gmaj7', 'Gm6', 'D/F#', 'Bm7', 'Em7', 'A7', 'D', 'Asus4 A',               # A''
]

# the tune: bar -> [(beat, note, beats)]. Celesta, except the middle eight
_PHRASE_1 = [(0, 78, 1.5), (1.5, 81, 0.5), (2, 86, 2)]
_PHRASE_2 = [(0, 83, 1.5), (1.5, 81, 0.5), (2, 78, 2)]
CELESTA = {
    1: _PHRASE_1, 2: _PHRASE_2,
    3: [(0, 79, 1), (1, 81, 1), (2, 83, 1.5), (3.5, 86, 0.5)],
    4: [(0, 88, 2), (2, 85, 2)],
    5: [(0, 78, 1.5), (1.5, 81, 0.5), (2, 86, 1), (3, 88, 1)],
    6: [(0, 90, 2), (2, 88, 1), (3, 85, 1)],
    7: [(0, 86, 1.5), (1.5, 83, 0.5), (2, 81, 1), (3, 79, 1)],
    8: [(0, 81, 3)],
    9: _PHRASE_1, 10: _PHRASE_2,
    11: [(0, 79, 1), (1, 83, 1), (2, 86, 1.5), (3.5, 88, 0.5)],
    12: [(0, 88, 1.5), (1.5, 86, 0.5), (2, 85, 2)],
    13: [(0, 86, 1.5), (1.5, 85, 0.5), (2, 83, 2)],
    14: [(0, 83, 1), (1, 81, 1), (2, 79, 1), (3, 78, 1)],
    15: [(0, 76, 1.5), (1.5, 79, 0.5), (2, 83, 1), (3, 81, 1)],
    16: [(0, 81, 3)],
    25: _PHRASE_2,
    26: [(0, 86, 2), (2, 88, 1), (3, 86, 1)],
    27: [(0, 81, 1.5), (1.5, 78, 0.5), (2, 81, 1), (3, 86, 1)],
    28: [(0, 90, 2), (2, 88, 1), (3, 86, 1)],
    29: [(0, 83, 1.5), (1.5, 86, 0.5), (2, 88, 2)],
    30: [(0, 85, 1.5), (1.5, 83, 0.5), (2, 81, 1), (3, 79, 1)],
    31: [(0, 78, 3)],
    32: [(0, 81, 2), (2, 79, 1), (3, 76, 1)],
}
PIANO_TUNE = {
    17: [(0, 71, 1.5), (1.5, 69, 0.5), (2, 71, 1), (3, 74, 1)],
    18: [(0, 73, 2), (2, 76, 1), (3, 73, 1)],
    19: [(0, 69, 1.5), (1.5, 66, 0.5), (2, 69, 1), (3, 73, 1)],
    20: [(0, 71, 3)],
    21: [(0, 67, 1), (1, 71, 1), (2, 76, 1.5), (3.5, 74, 0.5)],
    22: [(0, 73, 1), (1, 76, 1), (2, 81, 2)],
    23: [(0, 78, 1.5), (1.5, 76, 0.5), (2, 74, 1), (3, 73, 1)],
    24: [(0, 74, 2), (2, 72, 2)],
}

# the piano's rocking figure, in eighths: which of the four chord notes
# (None: the left hand's bass note)
ROCK = [None, 0, 1, 2, 3, 2, 1, 0]
ROCK_B = [None, 1, 2, 3, None, 3, 2, 1]          # the middle eight: a wider sway


def _spans(bar):
    """[(start beat, beats, chord name)] for one bar."""
    names = PROGRESSION[bar - 1].split()
    each = 4.0 / len(names)
    return [(i * each, each, nm) for i, nm in enumerate(names)]


def _at(bar, beat):
    return (bar - 1) * BAR + beat * BEAT


class Stem:
    """One instrument's track, stereo, long enough for the loop and its tail."""

    def __init__(self):
        self.y = np.zeros((n_of(LOOP + TAIL), 2))

    def put(self, t, x, gain=1.0, pan=0.0):
        a = max(0, n_of(t))
        x = dsp.pan(x, pan) if x.ndim == 1 else x
        e = min(len(self.y), a + len(x))
        if e > a:
            self.y[a:e] += gain * x[:e - a]


def _human(rng, t, v, dt=0.007, dv=0.035):
    """A player's hands: never quite on the grid, never quite as loud."""
    return t + rng.normal(0, dt / 2), float(np.clip(v + rng.normal(0, dv / 2), 0.05, 1.0))


_PIANO = {}


def _piano(m, vel, hold, rng):
    """Felt-piano notes, kept and reused like a sampled piano's (two takes
    of each, chosen at random) so the long loop renders in reasonable time."""
    key = (m, round(vel / 0.04) * 0.04, round(hold, 1), int(rng.integers(0, 2)))
    if key not in _PIANO:
        _PIANO[key] = ins.felt_piano(midi(m), dsp.rng_for('piano-%d-%d' % (m, key[3])), vel=key[1], hold=key[2])
    return _PIANO[key]


def _piano_stem(rng):
    s = Stem()
    for bar in range(1, BARS + 1):
        middle = 17 <= bar <= 24
        figure = ROCK_B if middle else ROCK
        for start, beats, name in _spans(bar):
            bass, notes = CHORDS[name]
            for k in range(int(round(beats * 2))):
                beat = start + 0.5 * k
                idx = None if k == 0 else figure[int(round(beat * 2)) % 8]   # a new chord: its bass first
                m = bass if idx is None else notes[idx]
                hold = (start + beats - beat) * BEAT + 0.04          # held down till the pedal changes
                v = 0.42 if idx is None else (0.30 if idx < 3 else 0.34)
                if k == 0 and idx is not None:
                    v += 0.03
                t, v = _human(rng, _at(bar, beat), v)
                pan = -0.25 if idx is None else -0.12 + 0.08 * idx
                s.put(t, _piano(m, v, hold, rng), 1.0, pan)
        for beat, m, beats in PIANO_TUNE.get(bar, ()):
            t, v = _human(rng, _at(bar, beat), 0.58 if beat == 0 else 0.52, dt=0.005)
            s.put(t, _piano(m, v, beats * BEAT + 0.05, rng), 1.15, 0.05)
    return s.y


def _celesta_stem(rng):
    s = Stem()
    for bar, phrase in CELESTA.items():
        for beat, m, beats in phrase:
            t, v = _human(rng, _at(bar, beat), 0.62 if beat in (0, 2) else 0.55, dt=0.005)
            ring = min(3.0, beats * BEAT + 1.2)
            s.put(t, ins.celesta(midi(m), rng, vel=v, seconds=ring), 1.0, 0.18)
    return s.y


def _strings_stem(rng):
    """The harmony held by a few strings, one chord flowing into the next."""
    s = Stem()
    for bar in range(1, BARS + 1):
        lift = 1.25 if 17 <= bar <= 24 else 1.0
        for start, beats, name in _spans(bar):
            bass, notes = CHORDS[name]
            voicing = sorted(set([bass + 12] + list(notes[1:])))
            for i, m in enumerate(voicing):
                x = ins.string_pad(midi(m), rng, beats * BEAT + 0.35, attack=0.7, release=1.1, voices=3)
                s.put(_at(bar, start) - 0.15, x, lift * (0.9 if i == 0 else 0.75), -0.45 + 0.3 * i)
    return s.y


def _bass_stem(rng):
    """A double bass, plucked: the root on the one, the root or fifth on three."""
    s = Stem()
    for bar in range(1, BARS + 1):
        spans = _spans(bar)
        for i, (start, beats, name) in enumerate(spans):
            root = CHORDS[name][0] - 12
            hits = [(start, root)]
            if len(spans) == 1:
                fifth = root + 7 if bar % 2 else root
                hits.append((2.0, fifth))
            for beat, m in hits:
                t, v = _human(rng, _at(bar, beat), 0.7 if beat == 0 else 0.58)
                s.put(t, ins.upright_bass(midi(m), rng, vel=v, hold=1.85 * BEAT), 1.0, -0.05)
    return s.y


def _bells_stem(rng):
    """Sleigh bells at the turn of each half: a breath before the tune comes round."""
    s = Stem()
    for bar, strength in ((16, 0.7), (32, 0.7), (8, 0.4), (24, 0.45)):
        x = ins.sleigh_bells([(0.0, strength, 0.55), (0.75 * BEAT, strength * 0.7, 0.5)], rng)
        s.put(_at(bar, 3.0), x, 1.0, 0.3)
    return s.y


def _wind(rng):
    """The night outside: a faint, slowly gusting wind, seamless on its own."""
    L, X = n_of(LOOP), n_of(4.0)
    raw = ins.wind(LOOP + 4.0, rng, base=340.0)
    raw = dsp.lp(raw, 1600)
    y = raw[:L].copy()
    w = np.sqrt(dsp.ramp_up(X))[:, None]
    y[:X] = raw[:X] * w + raw[L:L + X] * np.sqrt(1 - w ** 2)
    return y


def _active_db(x, floor=-40.0):
    """How loud a part is while it is playing (its silences left out)."""
    m = x.mean(axis=1)
    w = n_of(0.2)
    p = np.convolve(m ** 2, np.ones(w) / w, mode='same')
    on = p > p.max() * 10 ** (floor / 10.0)
    return 10 * np.log10(np.mean(m[on] ** 2) + 1e-20)


def _set(x, db):
    return x * 10 ** ((db - _active_db(x)) / 20.0)


def snowfall():
    rng = dsp.rng_for('snowfall')
    hall = dsp.make_ir(2.3, 3.2, dsp.rng_for('snowfall-hall'), predelay=0.022, early=7, bright=0.75, width=1.0)
    room = dsp.make_ir(0.8, 1.2, dsp.rng_for('snowfall-room'), predelay=0.01, early=6, bright=0.8, width=0.8)

    def space(x, ir):
        n = len(x)
        return np.stack([dsp.signal.fftconvolve(x[:, c], ir[:, c])[:n] for c in range(2)], 1)

    # each part at its level (dB, while it plays), and how much of it the hall hears
    piano = _set(_piano_stem(dsp.rng_for('snowfall-piano')), -20.0)
    celesta = _set(_celesta_stem(dsp.rng_for('snowfall-celesta')), -22.0)
    strings = _set(_strings_stem(dsp.rng_for('snowfall-strings')), -31.0)
    bass = _set(_bass_stem(dsp.rng_for('snowfall-bass')), -25.0)
    bells = _set(_bells_stem(dsp.rng_for('snowfall-bells')), -33.0)

    dry = piano + celesta + strings + bass + bells
    y = (dry + space(0.30 * piano + 0.42 * celesta + 0.50 * strings + 0.45 * bells, hall)
         + space(0.18 * bass, room))
    # fold what rings past the end back onto the start: the loop is seamless
    L, T = n_of(LOOP), n_of(TAIL)
    y[:T] += y[L:L + T]
    y = y[:L]
    y += _set(_wind(rng), -42.0)

    # a little air over the felt (a phone's speaker plays little else), nothing
    # under what a speaker can play; filtered as the circle it is, so the seam
    # stays seamless. The voice gets its room from the game, which lowers the
    # music while anyone speaks.
    z = np.concatenate([y, y, y])
    z = dsp.hp(z, 32.0)
    z = dsp.shelf_hi(z, 2200.0, 4.0)
    z = dsp.shelf_hi(z, 9000.0, -2.0)
    y = z[L:2 * L]
    y *= 10 ** ((-19.0 - _k_db(y)) / 20.0)
    return dsp.soft_limit(y, -1.0)


def _k_db(x):
    k = dsp.k_weight(x.mean(axis=1))
    return 10 * np.log10(np.mean(k ** 2) + 1e-20)


TRACKS = {'snowfall': snowfall}
