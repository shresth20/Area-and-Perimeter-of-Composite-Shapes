"""dsp.py -- the building blocks every sound in the game is made of.

Natural sounds, not beeps: each one is modelled on how the real thing makes
its noise.

  struck things   modal synthesis: a sum of decaying sine modes at the
                  object's own (inharmonic) ratios, struck by a mallet --
                  a half-sine contact pulse whose length is its softness
  rubbed things   friction: noise shaped by the material (its band), made
                  rough by stick-slip (a fast random grain on the level),
                  with slow pressure changes on top
  moving air      noise through a resonant band that sweeps with the speed
  plucked strings additive: harmonics with the pluck's own spectrum, the
                  high ones dying first
  space           a reverb built from noise that decays in four bands at
                  four rates (highs die first), with early reflections

Everything is float64 numpy at 48 kHz; stereo is (n, 2).
"""
import numpy as np
from scipy import signal

SR = 48000


def n_of(seconds):
    return int(round(seconds * SR))


def t_of(seconds):
    return np.arange(n_of(seconds)) / SR


def rng_for(name, k=0):
    """A random stream of its own for every sound, so a rebuild is identical."""
    seed = (sum((i + 1) * ord(c) for i, c in enumerate(name)) * 7919 + k * 104729) % (2 ** 32)
    return np.random.default_rng(seed)


def midi(m):
    return 440.0 * 2.0 ** ((m - 69) / 12.0)


# ---- noise -------------------------------------------------------------------

def white(n, rng):
    return rng.standard_normal(n)


def pink(n, rng):
    """1/f noise, shaped in the frequency domain; nothing under 20 Hz (no
    offset, no rumble a speaker would only push air with)."""
    x = rng.standard_normal(n)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    g = np.zeros_like(f)
    ok = f >= 20.0
    g[ok] = 1.0 / np.sqrt(f[ok] / 1000.0)
    y = np.fft.irfft(X * g, n)
    return y / (np.std(y) + 1e-12)


def smooth_noise(n, rate_hz, rng):
    """A slow random curve (about rate_hz wiggles a second), mean 0, std ~1."""
    k = max(2, int(n / SR * rate_hz) + 3)
    pts = rng.standard_normal(k)
    x = np.linspace(0, k - 1, n)
    i = np.floor(x).astype(int)
    i = np.clip(i, 0, k - 2)
    fr = x - i
    fr = fr * fr * (3 - 2 * fr)                      # smoothstep between points
    return pts[i] * (1 - fr) + pts[i + 1] * fr


# ---- filters -----------------------------------------------------------------

def _sos(kind, f, order):
    nyq = SR / 2.0
    if kind == 'band':
        lo, hi = f
        lo = max(10.0, min(lo, nyq * 0.95))
        hi = max(lo * 1.05, min(hi, nyq * 0.98))
        return signal.butter(order, [lo, hi], 'bandpass', fs=SR, output='sos')
    f = max(10.0, min(f, nyq * 0.98))
    return signal.butter(order, f, kind, fs=SR, output='sos')


def lp(x, f, order=2):
    return signal.sosfilt(_sos('lowpass', f, order), x, axis=0)


def hp(x, f, order=2):
    return signal.sosfilt(_sos('highpass', f, order), x, axis=0)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(_sos('band', (lo, hi), order), x, axis=0)


def _biquad(kind, f0, q, gain_db=0.0):
    """RBJ cookbook biquads: 'peak', 'band' (0 dB peak), 'lowshelf', 'highshelf'."""
    A = 10 ** (gain_db / 40.0)
    w = 2 * np.pi * min(f0, SR * 0.49) / SR
    cw, sw = np.cos(w), np.sin(w)
    alpha = sw / (2 * q)
    if kind == 'peak':
        b = [1 + alpha * A, -2 * cw, 1 - alpha * A]
        a = [1 + alpha / A, -2 * cw, 1 - alpha / A]
    elif kind == 'band':
        b = [alpha, 0.0, -alpha]
        a = [1 + alpha, -2 * cw, 1 - alpha]
    elif kind == 'lowshelf':
        sq = 2 * np.sqrt(A) * alpha
        b = [A * ((A + 1) - (A - 1) * cw + sq), 2 * A * ((A - 1) - (A + 1) * cw), A * ((A + 1) - (A - 1) * cw - sq)]
        a = [(A + 1) + (A - 1) * cw + sq, -2 * ((A - 1) + (A + 1) * cw), (A + 1) + (A - 1) * cw - sq]
    elif kind == 'highshelf':
        sq = 2 * np.sqrt(A) * alpha
        b = [A * ((A + 1) + (A - 1) * cw + sq), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - sq)]
        a = [(A + 1) - (A - 1) * cw + sq, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - sq]
    else:
        raise ValueError(kind)
    b = np.array(b) / a[0]
    a = np.array(a) / a[0]
    return b, a


def peak(x, f0, q, gain_db):
    b, a = _biquad('peak', f0, q, gain_db)
    return signal.lfilter(b, a, x, axis=0)


def shelf_hi(x, f0, gain_db, q=0.7):
    b, a = _biquad('highshelf', f0, q, gain_db)
    return signal.lfilter(b, a, x, axis=0)


def shelf_lo(x, f0, gain_db, q=0.7):
    b, a = _biquad('lowshelf', f0, q, gain_db)
    return signal.lfilter(b, a, x, axis=0)


def sweep_band(x, fc, q, block=64):
    """A resonant band-pass whose centre follows fc (one value per sample):
    the voice of moving air. Coefficients change every `block` samples and
    the filter's state is carried across, so the sweep is smooth."""
    y = np.zeros_like(x)
    zi = np.zeros(2)
    for s in range(0, len(x), block):
        e = min(len(x), s + block)
        b, a = _biquad('band', float(fc[(s + e) // 2]), q)
        y[s:e], zi = signal.lfilter(b, a, x[s:e], zi=zi)
    return y


def sweep_lp(x, fc, block=64):
    """A 2-pole low-pass whose corner follows fc (per sample)."""
    y = np.zeros_like(x)
    zi = np.zeros(2)
    for s in range(0, len(x), block):
        e = min(len(x), s + block)
        f0 = float(min(fc[(s + e) // 2], SR * 0.45))
        w = 2 * np.pi * f0 / SR
        cw, sw = np.cos(w), np.sin(w)
        alpha = sw / (2 * 0.707)
        b = np.array([(1 - cw) / 2, 1 - cw, (1 - cw) / 2]) / (1 + alpha)
        a = np.array([1 + alpha, -2 * cw, 1 - alpha]) / (1 + alpha)
        y[s:e], zi = signal.lfilter(b, a, x[s:e], zi=zi)
    return y


# ---- envelopes -----------------------------------------------------------------

def ramp_up(n):
    """Raised-cosine 0 -> 1 over n samples (no corner, so no click)."""
    if n <= 0:
        return np.ones(0)
    return 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n))


def env_ar(n, attack, release_tau, hold=0.0):
    """Smooth attack (s), optional hold (s), then an exponential decay (tau, s)."""
    e = np.ones(n)
    na = min(n, n_of(attack))
    e[:na] = ramp_up(na)
    nh = n_of(hold)
    s = na + nh
    if s < n:
        e[s:] = np.exp(-np.arange(n - s) / SR / release_tau)
    return e


def env_bell(n, peak_at, rise_pow=2.0, fall_pow=2.0):
    """A hump: 0 -> 1 at fraction peak_at -> 0, curved by the powers."""
    x = np.linspace(0, 1, n)
    up = np.clip(x / max(peak_at, 1e-6), 0, 1)
    down = np.clip((x - peak_at) / max(1 - peak_at, 1e-6), 0, 1)
    rise = np.clip(np.sin(0.5 * np.pi * up), 0, 1) ** rise_pow
    fall = np.clip(np.cos(0.5 * np.pi * down), 0, 1) ** fall_pow
    return np.where(x < peak_at, rise, fall)


def end_fade(y, frac=0.35, longest=0.6, shortest=0.004):
    """Let a note die away by the end of its buffer instead of stopping dead
    (a cut-off ring is a click): a raised-cosine fade over its last part,
    like a hand coming down on the bar."""
    n = len(y)
    k = int(min(n, max(n_of(shortest), min(n_of(longest), n * frac))))
    if k <= 1:
        return y
    y = y.copy()
    r = ramp_up(k)[::-1]
    y[-k:] *= r if y.ndim == 1 else r[:, None]
    return y


def fade(x, fin=0.003, fout=0.01):
    """Fade the ends in and out (seconds), every channel."""
    x = x.copy()
    a, b = n_of(fin), n_of(fout)
    if a:
        x[:a] *= ramp_up(a) if x.ndim == 1 else ramp_up(a)[:, None]
    if b:
        r = ramp_up(b)[::-1]
        x[-b:] *= r if x.ndim == 1 else r[:, None]
    return x


# ---- struck things: modal synthesis -------------------------------------------------

def modes(freqs, taus, amps, seconds, rng=None, detune=0.0, chirp=None):
    """Sum of decaying sine modes (the impulse response of the object).
    detune: random spread (fraction) per mode, for a hand-made object.
    chirp: (fraction, tau) -- every mode starts that much sharp and settles,
    the way a struck bar or a plucked tine bends."""
    t = t_of(seconds)
    y = np.zeros_like(t)
    for f, tau, a in zip(freqs, taus, amps):
        if f >= SR * 0.47 or a == 0:
            continue
        if rng is not None and detune:
            f = f * (1 + detune * rng.uniform(-1, 1))
        if chirp:
            frac, ctau = chirp
            ph = 2 * np.pi * f * (t + frac * ctau * (1 - np.exp(-t / ctau)))
        else:
            ph = 2 * np.pi * f * t
        y += a * np.exp(-t / tau) * np.sin(ph)
    return y


def mallet(x, contact):
    """Strike with a mallet: convolve with a half-sine contact pulse of
    about `contact` seconds. Long contact = soft mallet = dull; short =
    bright. No two strikes last quite the same time, so the pulse is an
    average of a few lengths around `contact` -- which also keeps it from
    cancelling any one frequency outright, as a single half-sine does."""
    m = max(3, n_of(contact * 1.25) | 1)
    centre = (m - 1) / 2.0
    pulse = np.zeros(m)
    for s in (0.8, 0.9, 1.0, 1.1, 1.2):
        u = (np.arange(m) - centre) / max(1.0, contact * s * SR)
        p = np.where(np.abs(u) < 0.5, np.cos(np.pi * u), 0.0)
        pulse += p / (p.sum() + 1e-12)
    pulse /= pulse.sum()
    return signal.fftconvolve(x, pulse)[:len(x)]


def contact_for(f0, contact, lobe=0.2):
    """The mallet's contact time on a bar sounding f0: the smaller, stiffer
    bars of the high notes push it back sooner. Kept short enough that the
    bar's first overtones are still struck -- the instrument's own mode
    amplitudes, not the strike, decide its colour."""
    return min(contact, lobe / f0)


def click(seconds, lo, hi, rng, decay=0.0015):
    """A contact noise: a very short band-limited burst."""
    n = n_of(seconds)
    e = np.exp(-np.arange(n) / SR / decay)
    return bp(white(n, rng), lo, hi) * e


def thump(f, seconds, tau, sweep=0.0):
    """A low knock: a sine that may fall in pitch as it dies (a body)."""
    t = t_of(seconds)
    fr = f * (1 + sweep * np.exp(-t / 0.012))
    ph = 2 * np.pi * np.cumsum(fr) / SR
    return np.sin(ph) * np.exp(-t / tau) * ramp_up_to(len(t), 0.0008)


def ramp_up_to(n, seconds):
    e = np.ones(n)
    k = min(n, max(1, n_of(seconds)))
    e[:k] = ramp_up(k)
    return e


# ---- rubbed things: friction -----------------------------------------------------------

def friction(seconds, lo, hi, rng, grain=0.5, grain_rate=300.0, grit=0.0, grit_rate=60.0,
             grit_band=(3500, 9000), wobble=0.25, wobble_rate=2.5):
    """A surface rubbed: noise in the material's band (lo-hi Hz), made rough
    by stick-slip (grain: 0 smooth .. 1 very rough, at about grain_rate Hz),
    with sparse grit specks and a slow pressure wobble."""
    n = n_of(seconds)
    x = bp(white(n, rng), lo, hi, order=2)
    if grain > 0:
        g = np.abs(lp(white(n, rng), grain_rate, order=2))
        g /= (np.mean(g) + 1e-12)
        x *= (1 - grain) + grain * g
    if wobble > 0:
        x *= np.clip(1 + wobble * smooth_noise(n, wobble_rate, rng), 0.2, 2.0)
    x /= (np.std(x) + 1e-12)
    if grit > 0:
        specks = np.zeros(n)
        count = rng.poisson(grit_rate * seconds)
        where = rng.integers(0, n, count)
        specks[where] = rng.lognormal(0, 0.6, count) * rng.choice([-1, 1], count)
        specks = bp(specks, grit_band[0], grit_band[1])
        specks /= (np.std(specks) + 1e-12)
        x += grit * specks
    return x


def crackle(seconds, rate_curve, rng, band=(2500, 9000), decay=0.0025, spread=0.45):
    """Paper crinkle: sparse tiny clicks, as many per second as rate_curve
    says at each moment (one value per sample); spread is how much louder
    the odd one may be than the rest."""
    n = n_of(seconds)
    prob = np.clip(rate_curve / SR, 0, 1)
    hits = rng.random(n) < prob
    imp = np.zeros(n)
    imp[hits] = rng.lognormal(0, spread, hits.sum()) * rng.choice([-1, 1], hits.sum())
    k = np.exp(-np.arange(n_of(decay * 6)) / SR / decay)
    y = signal.fftconvolve(imp, k)[:n]
    return bp(y, band[0], band[1])


# ---- moving air ----------------------------------------------------------------------

def whoosh(seconds, f_path, q, env, rng, pinkish=True):
    """Air pushed past the ear: noise through a band that follows f_path
    (a list of (time fraction, Hz), log-interpolated), shaped by env."""
    n = n_of(seconds)
    src = pink(n, rng) if pinkish else white(n, rng)
    xs = np.array([p[0] for p in f_path]) * (n - 1)
    fs = np.log(np.array([p[1] for p in f_path]))
    fc = np.exp(np.interp(np.arange(n), xs, fs))
    y = sweep_band(src, fc, q)
    y *= env
    return y / (np.max(np.abs(y)) + 1e-12)


# ---- plucked and hammered strings -------------------------------------------------------

def string_note(f0, seconds, rng, pos=0.18, bright=1.0, tau1=1.5, tau_fall=0.55, nmax=40,
                inharm=0.0, attack=0.002, decay_pow=1.0, detune_cents=0.0, strings=1):
    """A plucked/struck string, additively: harmonic n at n*f0 (stretched by
    inharm), loud as the pluck at fraction `pos` makes it, dying faster the
    higher it is (tau1 / (1 + tau_fall*(n-1))**decay_pow)."""
    t = t_of(seconds)
    y = np.zeros_like(t)
    for s in range(strings):
        cents = 0.0 if strings == 1 else detune_cents * (s - (strings - 1) / 2.0) / max(1, (strings - 1) / 2.0)
        fs = f0 * 2 ** (cents / 1200.0)
        for k in range(1, nmax + 1):
            f = k * fs * np.sqrt(1 + inharm * k * k)
            if f > min(16000, SR * 0.45):
                break
            a = abs(np.sin(np.pi * k * pos)) / (k ** (1.0 + 0.4 / max(bright, 0.05)))
            a *= 1.0 / (1 + (f / (3500.0 * bright)) ** 2)
            tau = tau1 / (1 + tau_fall * (k - 1)) ** decay_pow
            y += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi))
    y /= strings
    y *= ramp_up_to(len(t), attack)
    return y


# ---- space ------------------------------------------------------------------------------

def make_ir(rt60, seconds, rng, predelay=0.012, early=6, bright=1.0, width=1.0):
    """A stereo impulse response: decorrelated noise decaying in four bands
    (rt60 is the mid band's; lows last longer, highs die sooner), after a
    few early reflections."""
    n = n_of(seconds)
    t = np.arange(n) / SR
    bands = [(20, 400, 1.25), (400, 2500, 1.0), (2500, 6000, 0.7 * bright), (6000, 16000, 0.42 * bright)]
    out = np.zeros((n, 2))
    pd = n_of(predelay)
    for ch in range(2):
        acc = np.zeros(n)
        for lo, hi, k in bands:
            nz = bp(white(n, rng), lo, hi, order=2)
            acc += nz * np.exp(-6.91 * t / max(0.05, rt60 * k))
        acc *= ramp_up_to(n, 0.006)
        acc = np.concatenate([np.zeros(pd), acc[:n - pd]])
        for _ in range(early):
            at = pd + n_of(rng.uniform(0.003, 0.045))
            if at < n:
                acc[at] += rng.uniform(0.25, 0.6) * rng.choice([-1, 1]) * np.std(acc[pd:pd + 2000] + 1e-9) * 30
        out[:, ch] = acc
    mid = out.mean(axis=1, keepdims=True)
    out = mid + (out - mid) * width
    return out / (np.sqrt(np.sum(out ** 2) / 2) + 1e-12)


def reverb(x, ir, wet=0.25, dry=1.0, tail=None):
    """x mono or stereo -> stereo, with `tail` seconds of room after it."""
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    extra = n_of(tail) if tail is not None else len(ir)
    pad = np.concatenate([x, np.zeros((extra, 2))])
    w = np.stack([signal.fftconvolve(pad[:, c], ir[:, c])[:len(pad)] for c in range(2)], 1)
    return dry * pad + wet * w


# ---- stereo and level -----------------------------------------------------------------------

def pan(x, p):
    """Mono -> stereo, constant power; p -1 (left) .. 1 (right), or one per sample."""
    th = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([x * np.cos(th), x * np.sin(th)], 1)


def stereo(x):
    return x if x.ndim == 2 else np.stack([x, x], 1)


def mix(*parts):
    """Add sounds of different lengths (each (offset_s, sound, gain))."""
    end = 0
    for off, s, g in parts:
        end = max(end, n_of(off) + len(s))
    out = np.zeros((end, 2))
    for off, s, g in parts:
        s = stereo(s)
        a = n_of(off)
        out[a:a + len(s)] += g * s
    return out


def k_weight(x):
    """Roughly how loud it sounds (ITU K-weighting, in shape)."""
    y = hp(x, 60, order=2)
    return shelf_hi(y, 1500, 4.0)


def loudness_peak_db(x, window=0.05):
    """The loudest 50 ms of the sound, K-weighted RMS in dBFS: what the ear
    takes as 'how loud' for a short effect."""
    m = x.mean(axis=1) if x.ndim == 2 else x
    k = k_weight(m)
    w = max(1, n_of(window))
    p = np.convolve(k ** 2, np.ones(w) / w, mode='valid') if len(k) > w else np.array([np.mean(k ** 2)])
    return 10 * np.log10(np.max(p) + 1e-20)


def trim_tail(x, floor_db=-66.0, keep=0.02):
    """Cut the silence after the sound has died away."""
    m = np.max(np.abs(stereo(x)), axis=1)
    thr = 10 ** (floor_db / 20.0) * (np.max(m) + 1e-12)
    idx = np.where(m > thr)[0]
    if not len(idx):
        return x[:1]
    end = min(len(x), idx[-1] + n_of(keep))
    return x[:end]


def soft_limit(x, ceiling_db=-1.0):
    """Keep peaks under the ceiling with a gentle knee (tanh above 70 %)."""
    c = 10 ** (ceiling_db / 20.0)
    knee = 0.7 * c
    y = x.copy()
    over = np.abs(y) > knee
    y[over] = np.sign(y[over]) * (knee + (c - knee) * np.tanh((np.abs(y[over]) - knee) / (c - knee)))
    return y
