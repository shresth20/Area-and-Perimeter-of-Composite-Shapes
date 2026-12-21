#!/usr/bin/env python3
"""Swifty's voice-over: every line he says, made into the game's clips.

Every line Swifty says has a key in locales/locales.json ("en"). Its clip
goes in assets/VO/en/<key>.webm, and its cues -- when each word of the line
is heard, in ms from the clip's start -- in voiceOver.en.cues. From those
js/pages.js puts each word on the board as it is said, and fires each beat
(a shape drawn, a card in, a part lit) on the phrase that names it.

The voice is made by tools/build_vo_takes.py, on this computer, with an
open-source AI voice (Kokoro): it writes each take with its exact word
timings, so steps 3-5 are not needed. A take can also be recorded
elsewhere -- with ElevenLabs only after the project's owner has typed in
the conversation the exact sentence "Yes I confirm use elevenlabs API"
(CLAUDE.md), and only for the request it was given for. This script never
calls a voice or transcription service; it does the rest:

  1  python3 tools/build_vo.py lines
       Every line the game says (a locale key the scripts use that is not a
       label), in lesson order, to tools/vo/lines.json: the words as shown,
       the words as the voice reads them ("10 − 5 = 5 cm." is said "10 minus
       5 equals 5 centimetres."), and the prompt to record.
  2  Make each line's take: tools/build_vo_takes.py (take, note and word
       timings), or record its prompt into tools/vo/takes/<key>.mp3 and put
       its lines.json entry beside it as <key>.json: what the take says.
  3  python3 tools/build_vo.py pack          (recorded takes only, to 5)
       Every take in one file, tools/vo/work/all.wav (16 kHz mono, GAP s of
       quiet between takes), and where each one sits, all.json: the whole
       script is word-timed in one transcription.
  4  Transcribe all.wav with word timestamps into tools/vo/work/all.words.json.
  5  python3 tools/build_vo.py words
       The transcript cut back into its takes: tools/vo/words/<key>.json.
  6  python3 tools/build_vo.py build [KEY ...]
       Each take trimmed and levelled, written as WebM/Opus to
       assets/VO/en/<key>.webm; its words matched against the transcript for
       one cue per word as the game cuts the line; locales.json and
       locales.js written (tools/build_locales.py). A take of words its line
       no longer has is refused: the voice says what the board shows.
  7  python3 tools/build_vo.py check
       Every line the game says has a clip, made from its present words,
       with a cue for each of them.

Needs Python 3 with numpy and scipy, and macOS's own afconvert (it decodes
the takes and encodes Opus; tools/audiolib/webm.py puts that into WebM).
Build-time only: its output is committed, so the game never needs it.
"""
import difflib
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import warnings

import numpy as np
from scipy import signal
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_locales  # noqa: E402
from audiolib import dsp, webm  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS_DIR = os.path.join(ROOT, 'js')
INDEX = os.path.join(ROOT, 'index.html')
VO_DIR = build_locales.VO_DIR
WORK = os.path.join(ROOT, 'tools', 'vo')
LINES = os.path.join(WORK, 'lines.json')
TAKES = os.path.join(WORK, 'takes')
WORDS = os.path.join(WORK, 'words')
PACKED = os.path.join(WORK, 'work')
MANIFEST = build_locales.MANIFEST

SR = 48000
VO_LOUDNESS = -19.0     # dB: K-weighted RMS while he is speaking
VO_BITRATE = 48000      # Opus, mono: speech
LEAD = 0.06             # s of quiet kept before his first word
TAIL = 0.22             # s kept after his last
GATE_DB = 42.0          # a 10 ms frame this far under the loudest is quiet
GAP = 1.5               # s of quiet between takes in the packed file
PACK_RATE = 16000
MIN_MATCH = 0.85        # of a line's words the transcript must agree with

# Who is speaking. For choosing or designing the voice, and kept here so
# every take of the script is recorded to the same brief.
VOICE_BRIEF = (
    "Swifty, a small, quick and cheerful swift bird who teaches maths to "
    "children of 9 to 12. Bright, warm and friendly; clear, unhurried and "
    "easy to follow; smiles while he talks. Encouraging when an answer is "
    "wrong, never babyish, never sarcastic.")
MODEL = 'eleven_v4'

# How a line is said, by what it is (see mood()): the model's own
# performance tags, put before the words. '' leaves it to the words.
TAGS = {
    'hello': '[excited]',
    'right': '[cheerfully]',
    'wrong': '[gently]',
    'ask': '',
    'tell': '',
}

# ---- which lines are said -------------------------------------------------

# Locale keys that are labels, never said: buttons, tags, units, sums,
# cards, captions...
LABEL = re.compile(r'^(btn|a11y|tag|unit|op|expr|card|lbl|plate|sum)(?=[A-Z0-9])')
NOT_SAID = {'pageTitle', 'rotateHint', 'titleHead', 'qMark', 'qShape', 'qWhole', 'qPlus', 's47Bottom'}


def load_lines():
    with open(build_locales.JSON_PATH, encoding='utf-8') as f:
        return json.load(f).get('en', {})


def script_order():
    """The game's scripts in the order index.html loads them."""
    with open(INDEX, encoding='utf-8') as f:
        html = f.read()
    names = re.findall(r'<script\s+src="js/([^"]+\.js)"', html)
    return [n for n in names if not n.startswith('vendor/')]


def said_keys(lines):
    """The keys of every line the game says, in the order the lesson first
    names them."""
    first = {}
    for rank, name in enumerate(script_order()):
        path = os.path.join(JS_DIR, name)
        if not os.path.isfile(path):
            continue
        with open(path, encoding='utf-8') as f:
            src = f.read()
        for m in re.finditer(r"""['"]([A-Za-z]\w*)['"]""", src):
            key = m.group(1)
            if key in lines and key not in first:
                first[key] = (rank, m.start())
    keys = [k for k in first if isinstance(lines[k], str)
            and k not in NOT_SAID and not LABEL.match(k)]
    return sorted(keys, key=lambda k: first[k])


def mood(key):
    if key == 'h1Hey':
        return 'hello'
    if re.search(r'(Right|Done)$', key) or key == 'endWell':
        return 'right'
    if re.search(r'(Wrong\d*|Inside)$', key) or key in ('pFirst', 'pOrder') or re.match(r'^w[A-Z]', key):
        return 'wrong'
    if key.endswith('Ask'):
        return 'ask'
    return 'tell'


# ---- the words as the voice reads them ------------------------------------

SAY_SYMBOL = {'+': 'plus', '−': 'minus', '–': 'minus', '-': 'minus', '=': 'equals',
              '×': 'times', '÷': 'divided by'}
SAY_UNIT = {'cm': ('centimetre', 'centimetres'), 'cm²': ('square centimetre', 'square centimetres'),
            'mm': ('millimetre', 'millimetres'), 'm²': ('square metre', 'square metres')}
TOKEN = re.compile(r'\S+\s*')
PARTS = re.compile(r'^([("\'“‘]*)(.*?)([.,!?:;)"\'”’]*)(\s*)$', re.S)


def tokens(text):
    """The line cut as the game cuts it: a word with the spaces after it
    (js/typer.js wordCuts, js/i18n.js cues). One cue per token."""
    return TOKEN.findall(text)


def said_parts(text):
    """Each token of the line, and what the voice says for it."""
    out = []
    prev = None
    for tok in tokens(text):
        lead, core, trail, space = PARTS.match(tok).groups()
        core = core.replace('*', '')
        if core in SAY_SYMBOL:
            word = SAY_SYMBOL[core]
        elif core in SAY_UNIT:
            one, many = SAY_UNIT[core]
            word = one if prev == '1' else many
        else:
            word = core
        out.append((tok, lead + word + trail + (' ' if space else '')))
        prev = core
    return out


def said_text(text):
    return ''.join(s for _, s in said_parts(text)).strip()


# ---- words, compared ------------------------------------------------------

ONES = ('zero one two three four five six seven eight nine ten eleven twelve '
        'thirteen fourteen fifteen sixteen seventeen eighteen nineteen').split()
TENS = '_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split()


def num_words(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ('' if n % 10 == 0 else ' ' + ONES[n % 10])
    if n < 1000:
        rest = n % 100
        return ONES[n // 100] + ' hundred' + ('' if not rest else ' ' + num_words(rest))
    return ' '.join(ONES[int(c)] for c in str(n))


def norm(s):
    """A stretch of words as comparable words: lower case, no punctuation,
    numbers and signs spelt out, one spelling of each unit."""
    s = s.lower().replace('’', "'").replace('‘', "'")
    s = s.replace("'", '')
    s = re.sub(r'(?<=\d)(cm²|cm)(?![a-z])', r' \1', s)          # "4cm" -> "4 cm"
    s = s.replace('cm²', ' square centimetres ')
    s = re.sub(r'\bcm\b', ' centimetres ', s)
    s = re.sub(r'centimet(?:er|re)s?', 'centimetre', s)            # one spelling, one number
    s = re.sub(r'(?<=\d)\s*[-−–]\s*(?=\d)', ' minus ', s)
    s = s.replace('+', ' plus ').replace('=', ' equals ').replace('×', ' times ')
    s = re.sub(r'\d+', lambda m: ' ' + num_words(int(m.group(0))) + ' ', s)
    s = re.sub(r'[^a-z]+', ' ', s)
    return s.split()


def expected_words(text):
    """The line's words as the voice says them, normalised, and for each
    token the index of its first word (None: a token with nothing said)."""
    words, first, pause = [], [], []
    for _, said in said_parts(text):
        w = norm(said)
        first.append(len(words) if w else None)
        words.extend(w)
        pause.extend([0] * (len(w) - 1) + ([1 if re.search(r'[.,!?:;]\W*\s*$', said) else 0] if w else []))
    return words, first, pause


def align(words, heard):
    """When each expected word starts, from the transcript's words (text,
    start) for the take. Unmatched words are put between their matched
    neighbours. Gives (times or None, the share of words matched)."""
    if not words or not heard:
        return None, 0.0
    said = [w for w, _ in heard]
    times = [None] * len(words)
    same = 0
    sm = difflib.SequenceMatcher(None, words, said, autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'equal':
            for k in range(i2 - i1):
                times[i1 + k] = heard[j1 + k][1]
            same += i2 - i1
        elif tag == 'replace':
            for k in range(i2 - i1):
                times[i1 + k] = heard[j1 + min(j2 - j1 - 1, k * (j2 - j1) // (i2 - i1))][1]
    known = [i for i, t in enumerate(times) if t is not None]
    if not known:
        return None, 0.0
    for i in range(len(times)):
        if times[i] is not None:
            continue
        before = [k for k in known if k < i]
        after = [k for k in known if k > i]
        if before and after:
            a, b = before[-1], after[0]
            times[i] = times[a] + (times[b] - times[a]) * (i - a) / float(b - a)
        elif after:
            times[i] = times[after[0]]
        else:
            times[i] = times[before[-1]] + 0.25 * (i - before[-1])
    for i in range(1, len(times)):
        times[i] = max(times[i], times[i - 1])
    return times, same / float(len(words))


def estimate(words, pause, on, off):
    """No transcript: each word's start spread over the speech by its length,
    with a rest after punctuation. Close, never exact."""
    weight = [len(w) + 1.0 + 4.0 * p for w, p in zip(words, pause)]
    total = sum(weight) or 1.0
    t, out = on, []
    for w in weight:
        out.append(t)
        t += (off - on) * w / total
    return out


def cues_of(text, times):
    """One cue (ms) per token of the line, from its words' start times."""
    words, first, _ = expected_words(text)
    cues = []
    for i, f in enumerate(first):
        if f is not None:
            cues.append(times[f])
        else:
            nxt = next((x for x in first[i + 1:] if x is not None), None)
            cues.append(times[nxt] if nxt is not None else (cues[-1] if cues else 0.0))
    ms = [max(0, int(round(c * 1000))) for c in cues]
    for i in range(1, len(ms)):
        ms[i] = max(ms[i], ms[i - 1])
    return ms


# ---- sound ----------------------------------------------------------------

def decode(path):
    """A take (mp3, wav, m4a, aiff...) as mono float samples at 48 kHz."""
    fd, wav = tempfile.mkstemp(suffix='.wav')
    os.close(fd)
    try:
        subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@%d' % SR, path, wav],
                       check=True, capture_output=True)
        with warnings.catch_warnings():
            # afconvert's WAV carries a FLLR chunk scipy does not know: harmless
            warnings.simplefilter('ignore', wavfile.WavFileWarning)
            rate, x = wavfile.read(wav)
    finally:
        try:
            os.remove(wav)
        except OSError:
            pass
    x = x.astype(np.float64) / 32768.0
    if x.ndim == 2:
        x = x.mean(axis=1)
    if rate != SR:
        x = signal.resample_poly(x, SR, rate)
    return x


def frames_db(x, hop):
    n = len(x) // hop
    if not n:
        return np.array([-200.0])
    fr = x[:n * hop].reshape(n, hop)
    return 10 * np.log10(np.mean(fr ** 2, axis=1) + 1e-20)


def finish(x):
    """The take as a clip: the quiet before and after cut back to LEAD and
    TAIL, the rumble taken out, levelled to VO_LOUDNESS while he speaks,
    eased in and out, peaks kept under -1 dBFS. Gives (clip, the take's
    second where the clip starts)."""
    hop = SR // 100
    db = frames_db(x, hop)
    live = np.where(db > max(db.max() - GATE_DB, -65.0))[0]
    if not len(live):
        raise ValueError('the take is silent')
    a = max(0, live[0] * hop - int(LEAD * SR))
    b = min(len(x), (live[-1] + 1) * hop + int(TAIL * SR))
    y = dsp.hp(x[a:b], 70.0, order=2)
    k = dsp.k_weight(y)
    kdb = frames_db(k, hop)
    speech = kdb[kdb > kdb.max() - GATE_DB]
    level = 10 * np.log10(np.mean(10 ** (speech / 10.0)))
    y = y * 10 ** ((VO_LOUDNESS - level) / 20.0)
    fade_in, fade_out = int(0.005 * SR), int(0.04 * SR)
    y[:fade_in] *= np.linspace(0, 1, fade_in)
    y[-fade_out:] *= np.linspace(1, 0, fade_out)
    return dsp.soft_limit(y, -1.0), a / float(SR)


def speech_span(y):
    """Where the speech in a finished clip starts and ends, in seconds."""
    hop = SR // 100
    db = frames_db(y, hop)
    live = np.where(db > db.max() - GATE_DB)[0]
    return live[0] * hop / float(SR), (live[-1] + 1) * hop / float(SR)


# ---- files ----------------------------------------------------------------

def read_json(path, default=None):
    if not os.path.isfile(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')


TAKE_EXT = ('.mp3', '.wav', '.m4a', '.aiff', '.aif', '.caf')


def take_of(key):
    for ext in TAKE_EXT:
        p = os.path.join(TAKES, key + ext)
        if os.path.isfile(p):
            return p
    return None


def transcript_words(obj):
    """The words of a transcript, as [(text, start, end)], from Scribe's JSON
    (its own, or as a list of words)."""
    if isinstance(obj, dict):
        for k in ('words', 'transcripts', 'transcript', 'result'):
            if k in obj:
                return transcript_words(obj[k])
        return []
    if isinstance(obj, list) and obj and isinstance(obj[0], dict) and 'words' in obj[0]:
        return transcript_words(obj[0])
    out = []
    for w in obj or []:
        if not isinstance(w, dict) or w.get('type', 'word') != 'word':
            continue
        text = w.get('text', w.get('word', ''))
        if text.strip() and w.get('start') is not None:
            out.append((text.strip(), float(w['start']), float(w.get('end', w['start']))))
    return out


# ---- the steps ------------------------------------------------------------

def cmd_lines(_args):
    lines = load_lines()
    out = []
    for key in said_keys(lines):
        text = lines[key]
        said = said_text(text)
        tag = TAGS[mood(key)]
        out.append({'key': key, 'text': text, 'said': said, 'mood': mood(key),
                    'prompt': (tag + ' ' if tag else '') + said})
    write_json(LINES, {'voice': VOICE_BRIEF, 'model': MODEL, 'lines': out})
    for e in out:
        print('%-13s %-6s %s' % (e['key'], e['mood'], e['said']))
    chars = sum(len(e['prompt']) for e in out)
    print('\n%d lines, %d characters -> %s' % (len(out), chars, os.path.relpath(LINES, ROOT)))


def cmd_pack(_args):
    lines = load_lines()
    keys = [k for k in said_keys(lines) if take_of(k)]
    if not keys:
        sys.exit('no takes in %s' % os.path.relpath(TAKES, ROOT))
    gap = np.zeros(int(GAP * PACK_RATE))
    parts, places, t = [], [], 0.0
    for key in keys:
        x = signal.resample_poly(decode(take_of(key)), PACK_RATE, SR)
        places.append({'key': key, 'start': round(t, 4), 'end': round(t + len(x) / float(PACK_RATE), 4)})
        parts += [x, gap]
        t += (len(x) + len(gap)) / float(PACK_RATE)
    os.makedirs(PACKED, exist_ok=True)
    y = np.concatenate(parts)
    pcm = np.clip(np.round(y / max(1e-9, np.abs(y).max()) * 0.9 * 32767), -32768, 32767).astype(np.int16)
    wavfile.write(os.path.join(PACKED, 'all.wav'), PACK_RATE, pcm)
    write_json(os.path.join(PACKED, 'all.json'), {'gap': GAP, 'takes': places})
    print('%d takes, %.1f s -> tools/vo/work/all.wav' % (len(keys), t))


def cmd_words(args):
    src = args[0] if args else os.path.join(PACKED, 'all.words.json')
    places = read_json(os.path.join(PACKED, 'all.json'))
    if not places:
        sys.exit('run "pack" first')
    words = transcript_words(read_json(src))
    if not words:
        sys.exit('%s has no timed words' % src)
    half = places['gap'] / 2.0
    for p in places['takes']:
        mine = [{'text': w, 'start': round(s - p['start'], 3), 'end': round(e - p['start'], 3)}
                for w, s, e in words if p['start'] - half <= s < p['end'] + half]
        write_json(os.path.join(WORDS, p['key'] + '.json'), mine)
        print('%-13s %3d words' % (p['key'], len(mine)))


def cmd_build(args):
    lines = load_lines()
    keys = args or [k for k in said_keys(lines) if take_of(k)]
    made = read_json(MANIFEST, {})
    os.makedirs(VO_DIR, exist_ok=True)
    cues = {}
    problems = []
    for key in keys:
        take = take_of(key)
        if not take or key not in lines:
            problems.append('%s: no take, or no such line' % key)
            continue
        text = lines[key]
        note = read_json(os.path.splitext(take)[0] + '.json', {})
        if note.get('text', text) != text:
            problems.append('%s: the take says "%s", the line is now "%s" -- record it again'
                            % (key, note['text'], text))
            continue
        x = decode(take)
        clip, cut = finish(x)
        words, _, pause = expected_words(text)
        # the transcript's words, timed from the clip's start: "45" heard is
        # "forty five", both at the time it began
        heard = []
        for d in read_json(os.path.join(WORDS, key + '.json'), []):
            heard += [(w, d['start'] - cut) for w in norm(d['text'])]
        times, share = align(words, heard)
        how = 'matched %d%%' % round(share * 100)
        if times is None or share < MIN_MATCH:
            if heard:
                problems.append('%s: only %d%% of its words match the transcript -- listen, '
                                'and record it again if it is wrong' % (key, round(share * 100)))
            on, off = speech_span(clip)
            times = estimate(words, pause, on, off)
            how = 'estimated'
        size = webm.encode(clip, os.path.join(VO_DIR, key + '.webm'), bitrate=VO_BITRATE)
        cues[key] = cues_of(text, times)
        with open(take, 'rb') as f:
            take_hash = hashlib.sha1(f.read()).hexdigest()[:12]
        made[key] = {'text': text, 'said': note.get('said', said_text(text)),
                     'ms': int(round(len(clip) * 1000.0 / SR)), 'cues': how,
                     'take': os.path.basename(take), 'sha': take_hash}
        for k in ('voice_id', 'model_id'):
            if k in note:
                made[key][k] = note[k]
        print('%-13s %5.2f s  %5.1f kB  %s' % (key, len(clip) / float(SR), size / 1000.0, how))
    write_json(MANIFEST, dict(sorted(made.items())))
    # the locale is read only now and written at once: its lines may be
    # edited elsewhere while the clips above are being encoded
    data = build_locales.load()
    data.setdefault('voiceOver', {}).setdefault('en', {}).setdefault('cues', {}).update(cues)
    clips, _, _ = build_locales.list_clips(data)
    build_locales.save(data)
    print('\n%d clips listed in locales.json' % len(clips))
    for p in problems:
        print('warning: ' + p, file=sys.stderr)


def cmd_check(_args):
    lines = load_lines()
    data = build_locales.load()
    vo = data.get('voiceOver', {}).get('en', {})
    files, cues = vo.get('files', {}), vo.get('cues', {})
    made = read_json(MANIFEST, {})
    bad = 0
    for key in said_keys(lines):
        text = lines[key]
        n = len(tokens(text))
        why = None
        if not os.path.isfile(os.path.join(VO_DIR, key + '.webm')):
            why = 'no clip'
        elif key in made and made[key]['text'] != text:
            why = 'recorded as "%s"' % made[key]['text']
        elif key not in files:
            why = 'not listed in locales.json (run tools/build_locales.py)'
        elif len(cues.get(key) or []) != n:
            why = '%d cues for %d words' % (len(cues.get(key) or []), n)
        elif key in made and cues[key][-1] >= made[key]['ms']:
            why = 'its last cue is past the end of its clip'
        elif made.get(key, {}).get('cues') == 'estimated':
            why = 'cues estimated, not timed from a transcript'
        if why:
            bad += 1
            print('%-13s %s' % (key, why))
    if not bad:
        print('every line the game says has its clip and its cues')
    return 1 if bad else 0


COMMANDS = {'lines': cmd_lines, 'pack': cmd_pack, 'words': cmd_words, 'build': cmd_build, 'check': cmd_check}

if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        sys.exit(__doc__)
    sys.exit(COMMANDS[sys.argv[1]](sys.argv[2:]) or 0)
