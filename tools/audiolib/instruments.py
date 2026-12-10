"""instruments.py -- the real things the game's sounds are modelled on.

Each returns a mono float array at 48 kHz (dsp.SR), unscaled: the caller
sets the level. Ratios and decay times follow the physical object --
a marimba bar is tuned 1 : 4 : 10, a free bar (celesta, glockenspiel) rings
at 1 : 2.756 : 5.404, a kalimba tine at about 1 : 5.9, and so on -- which is
what makes them read as wood, metal and glass rather than as synthesizers.
"""
import functools

import numpy as np

from . import dsp
from .dsp import SR, n_of, t_of


def _rings_out(fn):
    """A struck or plucked note is made a set length long; this lets it die
    away by the end of that length rather than stop dead (which clicks)."""
    @functools.wraps(fn)
    def made(*args, **kwargs):
        return dsp.end_fade(fn(*args, **kwargs))
    return made


# ---- tuned percussion --------------------------------------------------------------

@_rings_out
def marimba(f0, rng, vel=0.8, seconds=1.3):
    """A rosewood bar over its resonator tube, struck with a yarn mallet.
    The tube sings the bar's own note, so it swells the fundamental and
    lets it ring a little longer -- one sound, never two that beat."""
    tau1 = 0.62 * (587.33 / f0) ** 0.55
    t = t_of(seconds)
    swell = 1.0 - np.exp(-t / 0.008)
    fund = (np.exp(-t / tau1) + 0.32 * swell * np.exp(-t / (1.25 * tau1))) * np.sin(2 * np.pi * f0 * t)
    over = dsp.modes([3.99 * f0, 9.85 * f0],
                     [0.085 * (587.33 / f0) ** 0.3, 0.028],
                     [0.45 * vel, 0.14 * vel], seconds, rng, detune=0.002)
    y = dsp.mallet(fund + over, dsp.contact_for(f0, 0.0019 - 0.0009 * vel))
    y += 0.035 * vel * np.pad(dsp.click(0.012, 300, 2600, rng, 0.002), (0, len(t)))[:len(t)]
    return y


@_rings_out
def celesta(f0, rng, vel=0.8, seconds=None):
    """Steel bars struck by felt hammers, a wooden box under them; a little
    of a music box's comb tine in the attack."""
    tau1 = 1.55 * (1000.0 / f0) ** 0.5
    seconds = seconds or min(3.5, tau1 * 3.2)
    y = dsp.modes([f0, 2.756 * f0, 5.404 * f0, 6.27 * f0, 8.933 * f0],
                  [tau1, tau1 / 4.2, tau1 / 11.0, 0.045, tau1 / 20.0],
                  [1.0, 0.20 * vel, 0.055 * vel, 0.05 * vel, 0.018 * vel],
                  seconds, rng, detune=0.0015)
    y = dsp.mallet(y, dsp.contact_for(f0, 0.00095 - 0.0003 * vel))
    y += 0.02 * vel * np.pad(dsp.click(0.006, 2000, 9000, rng, 0.0008), (0, len(y)))[:len(y)]
    return y


@_rings_out
def glock(f0, rng, vel=0.8, seconds=1.6):
    """A glockenspiel bar, brass mallet: brighter and harder than celesta."""
    tau1 = 1.4 * (1500.0 / f0) ** 0.4
    y = dsp.modes([f0, 2.756 * f0, 5.404 * f0],
                  [tau1, tau1 / 3.2, tau1 / 8.0],
                  [1.0, 0.38 * vel, 0.12 * vel], seconds, rng, detune=0.002)
    return dsp.mallet(y, dsp.contact_for(f0, 0.00035))


@_rings_out
def kalimba(f0, rng, vel=0.8, seconds=1.5):
    """A steel tine on a wooden box, plucked by a thumb: it bends down a hair
    as it is let go, and the box knocks once."""
    tau1 = 1.05 * (880.0 / f0) ** 0.45
    y = dsp.modes([f0, 5.92 * f0, 11.4 * f0], [tau1, 0.075, 0.022],
                  [1.0, 0.22 * vel, 0.05 * vel], seconds, rng, detune=0.001,
                  chirp=(0.0045, 0.018))
    y = dsp.mallet(y, dsp.contact_for(f0, 0.0011, lobe=0.15))
    box = dsp.thump(235.0, seconds, 0.028)
    y += 0.10 * vel * box
    y += 0.05 * vel * np.pad(dsp.click(0.01, 700, 5000, rng, 0.0012), (0, len(y)))[:len(y)]
    return y


@_rings_out
def wood_block(f1, rng, contact=0.0007, seconds=0.3, body=0.25):
    """A small block of hard wood, tapped: a short, dry 'tock'."""
    k = (900.0 / f1) ** 0.5
    y = dsp.modes([f1, 1.58 * f1, 2.24 * f1, 2.92 * f1, 3.62 * f1],
                  [0.05 * k, 0.03 * k, 0.02 * k, 0.014 * k, 0.010 * k],
                  [1.0, 0.55, 0.35, 0.22, 0.12], seconds, rng, detune=0.02)
    y = dsp.mallet(y, contact)
    y += 0.25 * np.pad(dsp.click(0.004, 2000, 9000, rng, 0.0005), (0, len(y)))[:len(y)]
    y += body * dsp.thump(175.0, seconds, 0.02)
    return y


@_rings_out
def metal_tick(freqs, rng, seconds=0.25, taus=None, amps=None):
    """A small metal part closing (the pivot of scissors, a latch)."""
    taus = taus or [0.06, 0.042, 0.03, 0.02]
    amps = amps or [1.0, 0.7, 0.5, 0.35]
    y = dsp.modes(freqs, taus, amps, seconds, rng, detune=0.01)
    return dsp.mallet(y, 0.0002)


@_rings_out
def handbell(f0, rng, vel=0.8, seconds=2.6):
    """A tuned handbell: hum an octave down, the prime, a strong twelfth."""
    y = dsp.modes([0.5 * f0, f0, 2.0 * f0, 2.4 * f0, 3.0 * f0, 4.2 * f0],
                  [2.2, 1.8, 0.9, 0.55, 0.7, 0.25],
                  [0.18, 1.0, 0.25, 0.12, 0.35 * vel, 0.08 * vel], seconds, rng, detune=0.001)
    return dsp.mallet(y, dsp.contact_for(f0, 0.0006))


# ---- strings -----------------------------------------------------------------------

@_rings_out
def harp(f0, rng, vel=0.8, seconds=None):
    """A gut string plucked by a finger near a third of its length."""
    tau1 = 2.4 * (262.0 / f0) ** 0.55
    seconds = seconds or min(4.0, tau1 * 2.6)
    y = dsp.string_note(f0, seconds, rng, pos=0.29, bright=0.7 + 0.4 * vel, tau1=tau1,
                        tau_fall=0.38, nmax=24, inharm=0.00004, attack=0.0025)
    y += 0.012 * vel * np.pad(dsp.lp(dsp.click(0.015, 200, 3000, rng, 0.003), 2500), (0, len(y)))[:len(y)]
    return y


@_rings_out
def upright_bass(f0, rng, vel=0.8, hold=2.0):
    """A plucked double bass: round, short-lived highs, the body's knock."""
    seconds = hold + 0.6
    y = dsp.string_note(f0, seconds, rng, pos=0.22, bright=0.45 + 0.2 * vel, tau1=2.2 * (55.0 / f0) ** 0.3,
                        tau_fall=0.7, nmax=18, inharm=0.00008, attack=0.006)
    y += 0.35 * dsp.thump(f0 * 2, seconds, 0.05)[:len(y)]
    t = t_of(seconds)
    damp = np.ones_like(t)
    h = n_of(hold)
    damp[h:] = np.exp(-(t[h:] - hold) / 0.12)                 # a hand stops it
    return y * damp


@_rings_out
def felt_piano(f0, rng, vel=0.6, hold=1.0):
    """An upright piano with a felt strip under its hammers: three strings a
    note, tuned a hair apart; stretched partials; a dark, soft attack; the
    damper falls at the end of `hold`."""
    seconds = hold + 1.0
    t = t_of(seconds)
    n = len(t)
    B = float(np.clip(0.00016 * (f0 / 262.0) ** 0.9, 0.00004, 0.0016))
    fc = (700.0 + 2200.0 * vel) * (f0 / 262.0) ** 0.25
    tau0 = 0.55 * (262.0 / f0) ** 0.45
    strings = [f0 * 2 ** (c * (1 + rng.uniform(-0.3, 0.3)) / 1200.0) for c in (-0.8, 0.05, 0.9)]
    y = np.zeros(n)
    for k in range(1, 40):
        stretch = k * np.sqrt(1 + B * k * k)
        if stretch * f0 > 7000:
            break
        a = (1.0 / k) / (1 + (stretch * f0 / fc) ** 2)
        a *= 0.35 + 0.65 * abs(np.sin(np.pi * k / 7.6))          # struck at 1/7.6 of the string
        if a < 3e-4:
            continue
        tf = tau0 / (1 + 0.32 * (k - 1))
        env = 0.72 * np.exp(-t / tf) + 0.28 * np.exp(-t / (5.0 * tf))
        ring = np.zeros(n)
        for fs in strings:
            ring += np.sin(2 * np.pi * stretch * fs * t + rng.uniform(0, 2 * np.pi))
        y += a * env * ring
    y /= 3.0
    y *= dsp.ramp_up_to(n, 0.004 + 0.004 * (1 - vel))
    h = n_of(hold)
    if h < n:
        y[h:] *= np.exp(-(t[h:] - hold) / 0.16)
    hammer = dsp.lp(dsp.white(n_of(0.03), rng), 1400) * np.exp(-np.arange(n_of(0.03)) / SR / 0.005)
    y[:len(hammer)] += 0.012 * vel * hammer
    return y * (0.5 + 0.5 * vel)


def _saw_table(f0, size=4096, top=4200.0):
    """One cycle of a soft, band-limited sawtooth (strings, bowed)."""
    x = np.arange(size) / size
    tab = np.zeros(size)
    k = 1
    while k * f0 < min(top * 2.2, SR * 0.45):
        a = (1.0 / k) / (1 + (k * f0 / top) ** 2)
        tab += a * np.sin(2 * np.pi * k * x)
        k += 1
    return np.concatenate([tab, tab[:1]])


def string_pad(f0, rng, seconds, attack=0.9, release=1.4, voices=4, detune=7.0, vib=0.0016):
    """A section of strings holding a note: a few players a few cents apart,
    each with a vibrato of their own; slow in, slow out."""
    n = n_of(seconds + release)
    t = np.arange(n) / SR
    tab = _saw_table(f0)
    size = len(tab) - 1
    y = np.zeros(n)
    for v in range(voices):
        cents = detune * ((v - (voices - 1) / 2.0) / max(1.0, (voices - 1) / 2.0)) + rng.normal(0, 1.2)
        f = f0 * 2 ** (cents / 1200.0)
        rate = rng.uniform(4.6, 5.6)
        fm = 1 + vib * np.sin(2 * np.pi * rate * t + rng.uniform(0, 6.3)) + 0.0006 * dsp.smooth_noise(n, 0.7, rng)
        ph = (np.cumsum(f * fm) / SR + rng.uniform(0, 1)) % 1.0
        y += np.interp(ph * size, np.arange(size + 1), tab)
    y /= voices
    env = np.ones(n)
    na = min(n, n_of(attack))
    env[:na] = dsp.ramp_up(na)
    s = n_of(seconds)
    if s < n:
        r = n - s
        env[s:] = np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return y * env


# ---- sleigh bells, applause, wind ------------------------------------------------------

def _bell_set(rng, count=9):
    bells = []
    for _ in range(count):
        base = rng.uniform(2300, 4700)
        ratios = np.array([1.0, 1.53, 2.17, 2.79, 3.48]) * rng.uniform(0.97, 1.03, 5)
        taus = np.array([0.11, 0.075, 0.05, 0.035, 0.022]) * rng.uniform(0.8, 1.25)
        amps = np.array([1.0, 0.7, 0.5, 0.33, 0.2])
        ir = dsp.modes(base * ratios, taus, amps, 0.35, rng)
        bells.append(ir)
    return bells


def sleigh_bells(shakes, rng, seconds=None, density=520.0):
    """A strap of jingle bells shaken: each shake (start s, strength, length s)
    is a flurry of pellets striking the bells -- `density` strikes a second
    across the strap at the height of a full-strength shake."""
    bells = _bell_set(rng)
    end = max(s + d for s, _, d in shakes) + 0.45
    seconds = seconds or end
    n = n_of(seconds)
    out = np.zeros(n)
    for ir in bells:
        imp = np.zeros(n)
        for start, strength, length in shakes:
            m = max(1, n_of(length))
            a = n_of(start)
            prof = dsp.env_bell(m, 0.3, 1.2, 1.6)
            prob = prof * (density * strength / len(bells)) / SR
            hits = rng.random(m) < np.clip(prob, 0, 1)
            idx = np.where(hits)[0] + a
            idx = idx[idx < n]
            imp[idx] += rng.lognormal(0, 0.5, len(idx)) * strength * rng.choice([-1, 1], len(idx))
        out += dsp.signal.fftconvolve(imp, ir)[:n]
    rattle = np.zeros(n)
    for start, strength, length in shakes:
        m = max(1, n_of(length))
        a = n_of(start)
        seg = dsp.hp(dsp.white(m, rng), 5000) * dsp.env_bell(m, 0.3) * 0.08 * strength
        rattle[a:a + m] += seg[:max(0, min(m, n - a))]
    return dsp.hp(out + rattle, 1500)


def applause(seconds, rng, peak_rate=75.0, rise=0.35, fall=1.4, clappers=16):
    """A small audience clapping: each clapper has a hand-shape of their own
    (a band of noise) and a place in the room."""
    n = n_of(seconds)
    t = np.arange(n) / SR
    profile = np.clip(t / max(rise, 1e-3), 0, 1) ** 1.5
    tail = np.clip((seconds - t) / max(fall, 1e-3), 0, 1) ** 1.3
    profile = profile * tail
    out = np.zeros((n, 2))
    for c in range(clappers):
        centre = rng.uniform(900, 2600)
        kn = n_of(0.03)
        kern = dsp.bp(dsp.white(kn, rng), centre / 1.9, centre * 1.9) * np.exp(-np.arange(kn) / SR / rng.uniform(0.006, 0.012))
        kern += 0.4 * dsp.lp(dsp.white(kn, rng), 500) * np.exp(-np.arange(kn) / SR / 0.004)
        rate = peak_rate / clappers
        prob = np.clip(profile * rate / SR, 0, 1)
        hits = rng.random(n) < prob
        imp = np.zeros(n)
        imp[hits] = rng.lognormal(0, 0.35, hits.sum())
        y = dsp.signal.fftconvolve(imp, kern)[:n]
        out += dsp.pan(y, rng.uniform(-0.8, 0.8))
    return out


def wind(seconds, rng, base=380.0):
    """Winter air over snow: a soft, slowly gusting band of noise, different
    in each ear."""
    n = n_of(seconds)
    out = np.zeros((n, 2))
    gust = np.clip(0.6 + 0.4 * dsp.smooth_noise(n, 0.12, rng), 0.15, 1.3)
    for ch in range(2):
        fc = base * np.exp(0.35 * dsp.smooth_noise(n, 0.18, rng)) * (0.8 + 0.35 * gust)
        y = dsp.sweep_band(dsp.pink(n, rng), fc, 0.9, block=256)
        y += 0.5 * dsp.lp(dsp.pink(n, rng), 220)
        out[:, ch] = y * gust
    return out / (np.std(out) + 1e-12)


# ---- glass and water ---------------------------------------------------------------------

def glass_swell(f0, rng, seconds=1.2, peak_at=0.36):
    """A wet finger round the rim of a glass: an almost pure tone that swells
    and fades, beating gently, with the breath of the rubbing in it."""
    n = n_of(seconds)
    t = np.arange(n) / SR
    env = dsp.env_bell(n, peak_at, 1.6, 1.8)
    tone = (np.sin(2 * np.pi * f0 * t) + 0.55 * np.sin(2 * np.pi * (f0 + 1.4) * t + 1.0)
            + 0.07 * np.sin(2 * np.pi * 2 * f0 * t) + 0.025 * np.sin(2 * np.pi * 3.01 * f0 * t))
    breath = dsp.sweep_band(dsp.white(n, rng), np.full(n, f0), 18.0)
    breath /= (np.std(breath) + 1e-12)
    air = dsp.bp(dsp.white(n, rng), 1800, 6500)
    air /= (np.std(air) + 1e-12)
    return (0.62 * tone + 0.10 * breath + 0.012 * air) * env


def water_drop(f0, rng, seconds=0.32, rise=1.25, tau=0.024):
    """A drop into water: the trapped bubble rings and rises in pitch as it
    shrinks (the classic 'plip')."""
    n = n_of(seconds)
    t = np.arange(n) / SR
    f = f0 * (1 + rise * (1 - np.exp(-t / 0.014)))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau) * dsp.ramp_up_to(n, 0.0005)
    y += 0.12 * np.pad(dsp.click(0.004, 1500, 9000, rng, 0.0005), (0, n))[:n]
    a = n_of(0.048)
    m = n - a
    t2 = np.arange(m) / SR
    f2 = 1.45 * f0 * (1 + 0.8 * (1 - np.exp(-t2 / 0.01)))
    y[a:] += 0.28 * np.sin(2 * np.pi * np.cumsum(f2) / SR) * np.exp(-t2 / 0.014) * dsp.ramp_up_to(m, 0.0004)
    return y


# ---- pencils and paper ---------------------------------------------------------------------

def pencil(seconds, rng, bright=1.0, rough=0.6):
    """Graphite dragged over paper: a scratchy band with grit in it, and the
    faint knock of the paper on the table under it."""
    x = dsp.friction(seconds, 1000 * bright, 7200 * bright, rng, grain=rough, grain_rate=420,
                     grit=0.32, grit_rate=140, grit_band=(3800, 9500), wobble=0.28, wobble_rate=3.2)
    x = dsp.peak(x, 3600 * bright, 0.9, 3.0)
    x = dsp.lp(x, 9000, order=2)
    body = dsp.lp(dsp.white(len(x), rng), 420)
    body /= (np.std(body) + 1e-12)
    return x + 0.10 * body


def paper(seconds, rng, lo=900, hi=5200, grain=0.45, crinkle=0.0, crinkle_rate=None):
    """A sheet of paper moving against something: a soft rush with, if asked,
    the tiny crackles of its fibres."""
    x = dsp.friction(seconds, lo, hi, rng, grain=grain, grain_rate=240, wobble=0.15, wobble_rate=2.0)
    if crinkle > 0:
        n = len(x)
        rate = crinkle_rate if crinkle_rate is not None else np.full(n, 220.0)
        c = dsp.crackle(seconds, rate, rng)
        x += crinkle * c / (np.std(c) + 1e-12)
    return x
