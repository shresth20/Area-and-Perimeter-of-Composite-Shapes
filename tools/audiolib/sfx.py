"""sfx.py -- every sound effect in the game, as a recipe.

The palette is the lesson's own world: a cream paper board in a snowy
winter night. Things on the board sound like the paper, pencil, cards and
wooden pieces they look like; the rewards ring like the season -- celesta,
music box, sleigh bells, a harp. Notes are all in D major (the music's
key), so a sound never clashes with the music under it.

SOUNDS maps a file name (assets/audio/sfx/<name>.webm) to a recipe; each
recipe takes its own random stream and returns stereo at 48 kHz.
"""
import numpy as np

from . import dsp
from . import instruments as ins
from .dsp import n_of, midi

# D major, by name
D4, E4, Fs4, G4, A4, B4 = (midi(m) for m in (62, 64, 66, 67, 69, 71))
D5, E5, Fs5, G5, A5, B5 = (midi(m) for m in (74, 76, 78, 79, 81, 83))
D6, E6, Fs6, G6, A6, B6 = (midi(m) for m in (86, 88, 90, 91, 93, 95))
D7 = midi(98)
Cs4, B3 = midi(61), midi(59)

_IR = {}


def ir(kind):
    """The three rooms: a small one (close, dry), a room, and a hall."""
    if kind not in _IR:
        r = dsp.rng_for('ir-' + kind)
        if kind == 'small':
            _IR[kind] = dsp.make_ir(0.3, 0.45, r, predelay=0.004, early=5, bright=0.9, width=0.7)
        elif kind == 'room':
            _IR[kind] = dsp.make_ir(0.7, 1.0, r, predelay=0.009, early=6, bright=0.85, width=0.85)
        else:
            _IR[kind] = dsp.make_ir(1.9, 2.6, r, predelay=0.018, early=7, bright=0.8, width=1.0)
    return _IR[kind]


def space(x, kind, wet, tail=None):
    return dsp.reverb(x, ir(kind), wet=wet, tail=tail)


def env_len(n, fn):
    return fn(n)


# ---- under the finger ------------------------------------------------------------------

def tap(k):
    """A button pressed: a light 'tock' of hard wood."""
    def make(rng):
        f1 = [980.0, 1120.0, 1260.0][k]
        x = ins.wood_block(f1, rng, contact=0.0008, seconds=0.22, body=0.22)
        return space(dsp.pan(x, [-0.06, 0.0, 0.06][k]), 'small', 0.12, tail=0.12)
    return make


def tick(rng):
    """The smallest touch: a fingernail on a hard surface."""
    x = dsp.modes([2400, 3900, 5300], [0.012, 0.008, 0.005], [1.0, 0.5, 0.3], 0.08, rng)
    x = dsp.mallet(x, 0.0003) + 0.2 * np.pad(dsp.click(0.003, 3000, 10000, rng, 0.0004), (0, n_of(0.08)))[:n_of(0.08)]
    return space(x, 'small', 0.08, tail=0.08)


def grab(rng):
    """A piece picked up off the board: a soft knock and a rustle."""
    knock = ins.wood_block(1900.0, rng, contact=0.0006, seconds=0.12, body=0.1)
    rustle = ins.paper(0.09, rng, 1600, 6000, grain=0.3) * dsp.env_ar(n_of(0.09), 0.004, 0.025)
    return space(dsp.mix((0, knock, 0.6), (0.005, rustle, 0.45)), 'small', 0.08, tail=0.1)


def snap(rng):
    """A wooden piece dropping into its place: a double clack, then it settles."""
    a = ins.wood_block(650.0, rng, contact=0.0003, seconds=0.25, body=0.4)
    b = ins.wood_block(930.0, rng, contact=0.0004, seconds=0.2, body=0.1)
    settle = dsp.thump(110.0, 0.22, 0.055)
    c = dsp.click(0.003, 3000, 9000, rng, 0.0005)
    return space(dsp.mix((0, a, 1.0), (0.017, b, 0.6), (0.005, settle, 0.5), (0, c, 0.2)), 'small', 0.12, tail=0.15)


def flip(rng):
    """A dropdown fanned open: three quick flicks of a card's edge."""
    parts = []
    for i, g in enumerate((0.6, 0.85, 0.5)):
        m = n_of(0.03)
        s = ins.paper(0.03, rng, 2000, 7000, grain=0.25) * dsp.env_ar(m, 0.003, 0.008)
        parts.append((0.03 * i, s, g))
    parts.append((0.075, tick(rng)[:, 0], 0.35))
    return space(dsp.mix(*parts), 'small', 0.08, tail=0.08)


# ---- the page --------------------------------------------------------------------------

def page_turn(k):
    """Continue: a page lifted, turned (crinkling) and laid flat."""
    def make(rng):
        dur = [0.62, 0.55][k]
        n = n_of(dur)
        env = dsp.env_bell(n, [0.42, 0.38][k], 1.4, 2.2)
        body = ins.paper(dur, rng, 700, 5600, grain=0.5, crinkle=0.55, crinkle_rate=env * 380)
        body = dsp.sweep_lp(body * env, 2200 + 5200 * env)
        air = dsp.lp(dsp.pink(n, rng), 600) * dsp.env_bell(n, 0.5)
        fn = n_of(0.06)
        flap = dsp.lp(dsp.white(fn, rng), 900) * np.exp(-np.arange(fn) / dsp.SR / 0.012)
        x = dsp.mix((0, body, 1.0), (0, air, 0.35),
                    (dur * 0.8, flap, 0.55), (dur * 0.8, dsp.thump([150.0, 140.0][k], 0.1, 0.025), 0.35))
        p = np.linspace(0.45, -0.45, len(x))
        x = np.stack([x[:, 0] * np.cos((p + 1) * np.pi / 4) * 1.41, x[:, 1] * np.sin((p + 1) * np.pi / 4) * 1.41], 1)
        return space(x, 'small', 0.15, tail=0.15)
    return make


def wipe(k):
    """The board cleared for the next scene: a cloth swept across, and back."""
    def make(rng):
        lens = [(0.24, 0.26), (0.3, 0.2)][k]
        parts = []
        for i, (L, g, p0) in enumerate(((lens[0], 1.0, -0.35), (lens[1], 0.7, 0.35))):
            m = n_of(L)
            s = ins.paper(L, rng, 600, 4200, grain=0.55) * dsp.env_bell(m, 0.45, 1.3, 1.8)
            if i:
                s = dsp.lp(s, 3000)
            parts.append((0.21 * i, dsp.pan(s, np.linspace(p0, -p0, m)), g))
        return space(dsp.mix(*parts), 'small', 0.12, tail=0.12)
    return make


def card(k):
    """A card laid on the board: a short rush of air, then it lands flat."""
    def make(rng):
        L = [0.07, 0.09, 0.06][k]
        m = n_of(L)
        swish = ins.paper(L, rng, 1400, 5500, grain=0.3) * dsp.ramp_up(m) ** 1.5
        fn = n_of(0.05)
        flap = dsp.lp(dsp.white(fn, rng), 900) * np.exp(-np.arange(fn) / dsp.SR / 0.012)
        x = dsp.mix((0, swish, 0.45), (L, flap, 0.9),
                    (L, dsp.thump([150.0, 135.0, 165.0][k], 0.12, 0.028), 0.55),
                    (L, dsp.click(0.004, 2500, 9000, rng, 0.0006), 0.35))
        return space(x, 'small', 0.14, tail=0.12)
    return make


def card_out(k):
    """A card slid away off the board."""
    def make(rng):
        m = n_of(0.28)
        s = ins.paper(0.28, rng, 1100, 4800, grain=0.35) * dsp.env_ar(m, 0.025, 0.07)
        return space(dsp.pan(s, np.linspace(0.0, [0.3, -0.3][k], m)), 'small', 0.1, tail=0.1)
    return make


def deal(k):
    """An answer card dealt onto the board: the flick off the pack, a slide."""
    def make(rng):
        sn = dsp.click(0.005, 2500, 9000, rng, 0.0007)
        m = n_of(0.12)
        swish = ins.paper(0.12, rng, 1800, 6500, grain=0.25) * dsp.env_ar(m, 0.008, 0.03)
        m2 = n_of(0.1)
        tail = ins.paper(0.1, rng, 600, 2500, grain=0.4) * dsp.env_ar(m2, 0.01, 0.03)
        x = dsp.mix((0, sn, 0.5), (0.002, swish, 1.0), (0.03, tail, 0.3))
        return space(dsp.pan(x[:, 0], [-0.25, 0.0, 0.25][k]), 'small', 0.1, tail=0.08)
    return make


def slide(k):
    """A shape slid across the paper."""
    def make(rng):
        dur = [0.7, 0.55][k]
        m = n_of(dur)
        s = ins.paper(dur, rng, 260, 2600, grain=0.5) * dsp.env_bell(m, 0.35, 1.3, 1.8)
        s = dsp.lp(s, 3200)
        return space(dsp.pan(s, np.linspace(-0.3, 0.3, m)), 'small', 0.12, tail=0.12)
    return make


def lift(rng):
    """A piece peeled off the board and carried away up into the air."""
    m = n_of(0.06)
    peel = ins.paper(0.06, rng, 1500, 6000, grain=0.3) * dsp.env_ar(m, 0.004, 0.015)
    n = n_of(1.1)
    air = dsp.whoosh(1.1, [(0, 500), (0.7, 2200), (1, 3200)], 1.2, dsp.env_bell(n, 0.55, 1.4, 1.6), rng)
    x = dsp.mix((0, peel, 0.8), (0.08, dsp.pan(air, np.linspace(0.0, 0.5, n)), 0.55))
    return space(x, 'room', 0.18, tail=0.2)


# ---- the pencil -------------------------------------------------------------------------

def _seamless(raw, length, xfade):
    """The first `length` s of raw, with its last `xfade` s folded over its
    start, so the end runs straight into the beginning when it loops."""
    L, X = n_of(length), n_of(xfade)
    y = raw[:L].copy()
    w = np.sqrt(dsp.ramp_up(X))
    if y.ndim == 2:
        w = w[:, None]
    y[:X] = raw[:X] * w + raw[L:L + X] * np.sqrt(1 - w ** 2)
    return y


def pencil_loop(rng):
    """Graphite on paper, steadily: shapes drawn, lines pulled. Loops."""
    raw = ins.pencil(3.9, rng)
    return dsp.stereo(_seamless(raw, 3.4, 0.5))


def swipe(k):
    """A short pencil line."""
    def make(rng):
        L = [0.24, 0.3, 0.36][k]
        m = n_of(L)
        s = ins.pencil(L, rng, bright=[1.0, 1.06, 0.95][k]) * dsp.env_bell(m, 0.28, 1.2, 1.6)
        return space(dsp.pan(s, [0.08, -0.05, 0.0][k]), 'small', 0.08, tail=0.08)
    return make


def dots(rng):
    """A dotted line: the pencil tapped along it, quick in the middle."""
    parts = []
    for i in range(12):
        x = i / 11.0
        at = 0.02 + 0.85 * (0.5 - 0.5 * np.cos(np.pi * x))
        g = rng.uniform(0.75, 1.1)
        tapn = dsp.click(0.006, 1800, 7000, rng, 0.0009)
        knock = dsp.thump(320.0, 0.03, 0.006)
        m = n_of(0.018)
        scrape = ins.pencil(0.018, rng) * dsp.env_ar(m, 0.002, 0.006)
        parts += [(at, tapn, g), (at, knock, 0.25 * g), (at + 0.001, scrape, 0.25 * g)]
    return space(dsp.mix(*parts), 'small', 0.1, tail=0.1)


def write(k):
    """A few figures written in pencil: quick strokes, short lifts."""
    pats = [[(0.00, 0.07), (0.10, 0.06), (0.19, 0.09), (0.31, 0.05)],
            [(0.00, 0.05), (0.07, 0.08), (0.18, 0.05), (0.26, 0.07), (0.36, 0.04)],
            [(0.00, 0.09), (0.13, 0.05), (0.21, 0.08)]]

    def make(rng):
        parts = []
        for i, (at, L) in enumerate(pats[k]):
            m = n_of(L)
            s = ins.pencil(L, rng, bright=1.0 if i % 2 == 0 else 1.12) * dsp.env_bell(m, 0.3, 1.2, 1.5)
            parts.append((at, s, rng.uniform(0.75, 1.0)))
        return space(dsp.mix(*parts), 'small', 0.1, tail=0.1)
    return make


# ---- paint and colour ----------------------------------------------------------------------

def wash(k):
    """A shape filling with colour: a soft, wet brush."""
    def make(rng):
        dur = [0.62, 0.5][k]
        m = n_of(dur)
        s = ins.paper(dur, rng, 260, 2400, grain=0.3) * dsp.env_bell(m, 0.3, 1.3, 2.0)
        air = dsp.bp(dsp.white(m, rng), 3000, 8000) * dsp.env_bell(m, 0.3)
        air /= (np.std(air) + 1e-12)
        return space(s + 0.08 * air, 'room', 0.2, tail=0.2)
    return make


def brush(rng):
    """The space inside a shape painted in, one broad stroke, left to right."""
    dur = 1.65
    m = n_of(dur)
    s = dsp.friction(dur, 450, 5000, rng, grain=0.7, grain_rate=90, wobble=0.2, wobble_rate=2.0)
    env = np.ones(m)
    a, r = n_of(0.14), n_of(0.35)
    env[:a] = dsp.ramp_up(a)
    env[-r:] = dsp.ramp_up(r)[::-1]
    s = dsp.sweep_lp(s * env, np.linspace(2500, 6000, m))
    return space(dsp.pan(s, np.linspace(-0.6, 0.6, m)), 'room', 0.18, tail=0.2)


# ---- air -------------------------------------------------------------------------------------

def skip(rng):
    """Skip: a quick rush of air past, left to right."""
    n = n_of(0.5)
    env = dsp.env_bell(n, 0.36, 1.5, 2.0)
    a = dsp.whoosh(0.5, [(0, 450), (0.38, 2600), (1, 700)], 1.6, env, rng)
    low = dsp.lp(dsp.pink(n, rng), 300) * env
    low /= (np.max(np.abs(low)) + 1e-12)
    x = a + 0.25 * low
    return space(dsp.pan(x, np.linspace(-0.5, 0.5, n)), 'small', 0.1, tail=0.1)


def whoosh(k):
    """A number thrown from the shape into the sum: a light rush of air."""
    def make(rng):
        n = n_of(0.45)
        path = [[(0, 800), (0.45, 3000), (1, 1400)], [(0, 650), (0.4, 2400), (1, 1100)]][k]
        a = dsp.whoosh(0.45, path, 1.4, dsp.env_bell(n, 0.4, 1.4, 1.8), rng)
        return space(dsp.pan(a, np.linspace(-0.45, 0.45, n)), 'small', 0.08, tail=0.08)
    return make


def drag_loop(rng):
    """A card slid round the board under a finger. Loops; the game sets its
    level from how fast the finger is moving."""
    raw = dsp.friction(2.9, 280, 2800, rng, grain=0.55, grain_rate=200, wobble=0.18, wobble_rate=1.6)
    raw = dsp.lp(raw, 3500)
    return dsp.stereo(_seamless(raw, 2.4, 0.5))


# ---- wood, glass and water on the figure ---------------------------------------------------------

LADDER = [D5, E5, Fs5, A5, B5, D6, E6, Fs6]


def note(k):
    """One bar of a marimba: the notes things land on, climbing as they come."""
    def make(rng):
        return space(ins.marimba(LADDER[k], rng, vel=0.75, seconds=1.1), 'room', 0.18, tail=0.25)
    return make


def glow(k):
    """A line breathing: a finger round the rim of a glass."""
    def make(rng):
        x = ins.glass_swell([D6, Fs6, A6][k], rng, seconds=1.15)
        return space(x, 'hall', 0.35, tail=0.6)
    return make


def drop(k):
    """A glowing point appearing: a drop into still water."""
    def make(rng):
        x = ins.water_drop([880.0, 1150.0][k], rng)
        return space(dsp.pan(x, [-0.1, 0.1][k]), 'room', 0.16, tail=0.2)
    return make


def snip(rng):
    """The shape cut in two: scissor blades sliding shut through paper,
    and the pivot's metal click."""
    L = 0.085
    m = n_of(L)
    blade = dsp.friction(L, 3000, 9500, rng, grain=0.4, grain_rate=600, wobble=0.1) * dsp.ramp_up(m) ** 1.5
    fibres = dsp.crackle(L, np.linspace(100, 900, m), rng)
    fibres /= (np.std(fibres) + 1e-12)
    clink = ins.metal_tick([2350, 3720, 5130, 6890], rng, seconds=0.2)
    c = dsp.click(0.003, 4000, 12000, rng, 0.0004)
    x = dsp.mix((0, blade, 0.5), (0, fibres, 0.25), (L, clink, 0.6), (L, c, 0.3),
                (L, dsp.thump(260.0, 0.08, 0.015), 0.2))
    return space(x, 'small', 0.1, tail=0.1)


# ---- a number popping in ------------------------------------------------------------------------

POP_NOTES = [A5, Fs5, B5]


def pop(k):
    """A length's number popping in beside its side, once the side has been
    drawn: a round, dry pop -- a finger pulled from a cheek, a cork eased
    out. A puff of air snaps, then the hollow rings, rising about an octave
    as it opens, onto a note of the music's key; a soft knock under it."""
    def make(rng):
        f1 = POP_NOTES[k]
        n = n_of(0.16)
        t = np.arange(n) / dsp.SR
        f = f1 * (0.5 + 0.5 * (1 - np.exp(-t / 0.011)))      # an octave under, up onto the note
        on = dsp.ramp_up_to(n, 0.0006)
        ring = np.sin(2 * np.pi * np.cumsum(f) / dsp.SR) * np.exp(-t / 0.03) * on
        hollow = np.sin(2 * np.pi * np.cumsum(f * 2.02) / dsp.SR) * np.exp(-t / 0.012) * on
        m = n_of(0.03)
        puff = dsp.bp(dsp.white(m, rng), 500, 3500) * np.exp(-np.arange(m) / dsp.SR / 0.004)
        snap = dsp.click(0.004, 1500, 8000, rng, 0.0005)
        knock = dsp.thump(f1 / 4, 0.08, 0.016)
        x = dsp.mix((0, ring, 1.0), (0, hollow, 0.12), (0, puff, 0.35), (0, snap, 0.22), (0, knock, 0.3))
        return space(dsp.pan(x[:, 0], [0.04, -0.04, 0.0][k]), 'small', 0.1, tail=0.1)
    return make


# ---- answers ----------------------------------------------------------------------------------------

def _glitter(rng, count, t0, t1, gain, lo=(93, 95, 98, 100, 102, 105)):
    parts = []
    for _ in range(count):
        f = midi(rng.choice(lo))
        at = t0 + (t1 - t0) * rng.random() ** 1.6
        g = ins.glock(f, rng, vel=0.6, seconds=0.5)
        parts.append((at, dsp.pan(g, rng.uniform(-0.7, 0.7)), gain * rng.uniform(0.5, 1.0)))
    return parts


def correct(k):
    """Right: two celesta notes, a fifth or a sixth apart, rising; a marimba
    under the first for warmth; a little glitter."""
    def make(rng):
        a, b = [(D6, A6), (Fs6, D7)][k]
        parts = [(0, ins.celesta(a, rng, vel=0.85, seconds=2.2), 0.9),
                 (0.085, ins.celesta(b, rng, vel=0.9, seconds=2.2), 1.0),
                 (0, ins.marimba(D5, rng, vel=0.6, seconds=1.0), 0.45)]
        parts += _glitter(rng, 6, 0.1, 0.45, 0.06)
        return space(dsp.mix(*parts), 'hall', 0.28, tail=0.9)
    return make


def wrong(k):
    """Not quite: two soft, low wooden notes stepping down. Kind, not a buzzer."""
    def make(rng):
        a, b = [(E4, Cs4), (D4, B3)][k]
        parts = []
        for at, f, g in ((0, a, 1.0), (0.13, b, 0.9)):
            x = ins.marimba(f, rng, vel=0.55, seconds=0.6)
            x *= np.exp(-np.arange(len(x)) / dsp.SR / 0.12)          # a hand on the bar
            parts.append((at, x, g))
        parts.append((0, ins.wood_block(420.0, rng, contact=0.0015, seconds=0.15, body=0.3), 0.25))
        return space(dsp.mix(*parts), 'room', 0.15, tail=0.3)
    return make


def burst(rng):
    """A little burst of confetti by a right answer: a soft pop, then
    glitter falling."""
    n = n_of(0.06)
    t = np.arange(n) / dsp.SR
    pop = dsp.lp(dsp.white(n, rng), 2200) * np.exp(-t / 0.006)
    pop = dsp.peak(pop, 900, 2.0, 6.0)
    bloop = np.sin(2 * np.pi * np.cumsum(np.linspace(420, 230, n)) / dsp.SR) * np.exp(-t / 0.02)
    parts = [(0, pop, 0.8), (0, bloop, 0.6)]
    parts += _glitter(rng, 14, 0.05, 0.75, 0.2)
    return space(dsp.mix(*parts), 'hall', 0.25, tail=0.7)


def sparkle(k):
    """A total or a key word lit: a quick celesta arpeggio, glitter after."""
    def make(rng):
        notes = [[D6, Fs6, A6, D7], [A5, D6, Fs6, A6]][k]
        parts = [(0.06 * i, ins.celesta(f, rng, vel=0.72 + 0.04 * i, seconds=2.2), 0.8)
                 for i, f in enumerate(notes)]
        parts += _glitter(rng, 8, 0.15, 0.6, 0.07)
        return space(dsp.mix(*parts), 'hall', 0.32, tail=1.0)
    return make


# ---- the lesson's own moments ---------------------------------------------------------------------

def ready(rng):
    """Continue is waiting: one kalimba note, open (the key's fifth)."""
    return space(ins.kalimba(A5, rng, vel=0.75), 'room', 0.22, tail=0.4)


def hint(rng):
    """The hand showing what to do: 'here!' on two kalimba notes."""
    x = dsp.mix((0, ins.kalimba(D6, rng, vel=0.6, seconds=1.2), 1.0),
                (0.12, ins.kalimba(A5, rng, vel=0.55, seconds=1.2), 0.9))
    return space(x, 'room', 0.25, tail=0.4)


def tag(rng):
    """A new section: two celesta notes and a shake of sleigh bells."""
    x = dsp.mix((0, ins.celesta(A5, rng, vel=0.75), 0.9),
                (0.14, ins.celesta(D6, rng, vel=0.8), 1.0),
                (0.14, ins.handbell(D6, rng, vel=0.6, seconds=2.0), 0.22),
                (0, ins.sleigh_bells([(0.0, 0.45, 0.14)], rng), 0.3))
    return space(x, 'hall', 0.3, tail=1.0)


def _gliss(rng, notes, t0, step, v0=0.5, v1=0.85):
    parts = []
    for i, m in enumerate(notes):
        v = v0 + (v1 - v0) * i / max(1, len(notes) - 1)
        parts.append((t0 + step * i, ins.harp(midi(m), rng, vel=v, seconds=2.2), 0.55))
    return parts


def start(rng):
    """Play: sleigh bells, a harp sweeping up, and a celesta chord."""
    parts = [(0, ins.sleigh_bells([(0.0, 1.0, 0.16), (0.24, 0.8, 0.15), (0.5, 0.5, 0.14)], rng), 0.5)]
    parts += _gliss(rng, [62, 64, 66, 69, 71, 74, 76, 78, 81], 0.04, 0.055)
    for i, f in enumerate((D6, Fs6, A6, D7)):
        parts.append((0.6 + 0.025 * i, ins.celesta(f, rng, vel=0.8), 0.7))
    n = n_of(0.7)
    parts.append((0, dsp.whoosh(0.7, [(0, 600), (0.8, 3000), (1, 2400)], 0.8, dsp.env_bell(n, 0.8, 1.5, 1.2), rng), 0.2))
    return space(dsp.mix(*parts), 'hall', 0.35, tail=1.6)


def celebrate(rng):
    """A scene done: harp up, sleigh bells, a celesta chord, strings under it."""
    parts = _gliss(rng, [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86], 0.0, 0.05)
    parts.append((0.05, ins.sleigh_bells([(0.0, 1.0, 0.16), (0.25, 0.85, 0.15), (0.51, 0.7, 0.15), (0.77, 0.45, 0.14)], rng), 0.45))
    for i, f in enumerate((D6, Fs6, A6, D7)):
        parts.append((0.6 + 0.02 * i, ins.celesta(f, rng, vel=0.82), 0.7))
    parts.append((0.92, ins.glock(A6, rng, vel=0.6), 0.3))
    parts.append((1.06, ins.glock(D7, rng, vel=0.6), 0.26))
    for f in (D5, Fs5, A5):
        parts.append((0.55, ins.string_pad(f, rng, 1.1, attack=0.25, release=1.0), 0.07))
    return space(dsp.mix(*parts), 'hall', 0.35, tail=1.4)


def finale(rng):
    """The lesson done: a music-box 'ta-da', harp, sleigh bells, strings,
    and a room of people clapping."""
    parts = []
    for at, f, v in ((0.0, A5, 0.75), (0.17, D6, 0.8), (0.34, Fs6, 0.85), (0.55, A6, 0.95)):
        parts.append((at, ins.celesta(f, rng, vel=v), 0.85))
    parts += _gliss(rng, [62, 64, 66, 69, 71, 74, 76, 78, 81], 0.0, 0.055, 0.45, 0.7)
    parts.append((0.55, ins.sleigh_bells([(0.0, 0.9, 0.15), (0.25, 0.8, 0.15), (0.5, 0.65, 0.15),
                                          (0.75, 0.5, 0.15), (1.0, 0.35, 0.14)], rng), 0.4))
    for i, f in enumerate((D6, Fs6, A6)):
        parts.append((1.0 + 0.02 * i, ins.celesta(f, rng, vel=0.75), 0.55))
    for f in (D4, Fs4, A4, D5):
        parts.append((0.5, ins.string_pad(f, rng, 2.6, attack=0.5, release=1.4), 0.06))
    parts.append((0.45, ins.applause(4.2, rng), 0.3))
    return space(dsp.mix(*parts), 'hall', 0.33, tail=1.2)


# ---- the list --------------------------------------------------------------------------------------------
# name -> (recipe, kind). kind 'loop': seamless, levelled by its average, no fades.
SOUNDS = {}
for _i in range(3):
    SOUNDS['tap-%d' % (_i + 1)] = (tap(_i), 'one')
    SOUNDS['card-%d' % (_i + 1)] = (card(_i), 'one')
    SOUNDS['deal-%d' % (_i + 1)] = (deal(_i), 'one')
    SOUNDS['swipe-%d' % (_i + 1)] = (swipe(_i), 'one')
    SOUNDS['write-%d' % (_i + 1)] = (write(_i), 'one')
    SOUNDS['glow-%d' % (_i + 1)] = (glow(_i), 'one')
    SOUNDS['pop-%d' % (_i + 1)] = (pop(_i), 'one')
for _i in range(2):
    SOUNDS['page-turn-%d' % (_i + 1)] = (page_turn(_i), 'one')
    SOUNDS['wipe-%d' % (_i + 1)] = (wipe(_i), 'one')
    SOUNDS['card-out-%d' % (_i + 1)] = (card_out(_i), 'one')
    SOUNDS['slide-%d' % (_i + 1)] = (slide(_i), 'one')
    SOUNDS['wash-%d' % (_i + 1)] = (wash(_i), 'one')
    SOUNDS['whoosh-%d' % (_i + 1)] = (whoosh(_i), 'one')
    SOUNDS['drop-%d' % (_i + 1)] = (drop(_i), 'one')
    SOUNDS['correct-%d' % (_i + 1)] = (correct(_i), 'one')
    SOUNDS['wrong-%d' % (_i + 1)] = (wrong(_i), 'one')
    SOUNDS['sparkle-%d' % (_i + 1)] = (sparkle(_i), 'one')
for _i in range(8):
    SOUNDS['note-%d' % (_i + 1)] = (note(_i), 'one')
SOUNDS.update({
    'tick': (tick, 'one'), 'grab': (grab, 'one'), 'snap': (snap, 'one'), 'flip': (flip, 'one'),
    'lift': (lift, 'one'), 'dots': (dots, 'one'), 'brush': (brush, 'one'), 'skip': (skip, 'one'),
    'snip': (snip, 'one'), 'burst': (burst, 'one'), 'ready': (ready, 'one'), 'hint': (hint, 'one'),
    'tag': (tag, 'one'), 'start': (start, 'one'), 'celebrate': (celebrate, 'one'), 'finale': (finale, 'one'),
    'pencil-loop': (pencil_loop, 'loop'), 'drag-loop': (drag_loop, 'loop'),
})
