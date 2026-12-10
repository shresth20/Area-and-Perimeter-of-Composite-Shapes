#!/usr/bin/env python3
"""Swifty's voice, made on this computer: every line of tools/vo/lines.json
said by Kokoro, an open-source AI voice (Kokoro-82M, Apache-2.0). Nothing is
sent to an online service to speak (ElevenLabs is not called), and nothing
here ships with the game: only the clips tools/build_vo.py makes from it.

    <venv>/bin/python -I tools/build_vo_takes.py [--force] [KEY ...]

For each line the game says (run `python3 tools/build_vo.py lines` first):
  tools/vo/takes/<key>.wav    the take, 24 kHz mono
  tools/vo/takes/<key>.json   its lines.json entry, and the voice, model and
                              speed that said it (build_vo.py refuses a take
                              whose words are no longer its line's)
  tools/vo/words/<key>.json   when each word starts and ends, from the
                              model's own durations: exact, so the
                              transcription steps of build_vo.py (pack,
                              words) are not needed
A take is made again only when its line, the voice or the speed has changed;
--force makes every one again. Then, with macOS's own python3:

    python3 tools/build_vo.py build && python3 tools/build_vo.py check

The voice is VOICE at SPEED, chosen on 2026-12-10 for VOICE_BRIEF in
build_vo.py: of Kokoro's best-rated male voices, the one whose pitch moves
the most and sounds brightest, slowed for 9-12 year olds: 0.85 (~157
words a minute) at first, then 0.78 (~9% slower) on 2026-12-10, when the
user asked for the voice slightly slower. SPEED stretches the words, not
the whole take. Change either and every take is made again, so Swifty never speaks in
two voices.

Setup, once (build-time only, ~1 GB, never shipped). Kokoro needs Python
3.10-3.12; macOS's own is 3.9:

    python3 -m venv <boot> && <boot>/bin/pip install uv
    UV_PYTHON_INSTALL_BIN=0 <boot>/bin/uv python install 3.12
    <boot>/bin/uv venv --seed --python 3.12 <venv>
    <boot>/bin/uv pip install --python <venv>/bin/python -r tools/vo/requirements.txt

The model is fetched from Hugging Face on first use, pinned to REVISION.
espeak-ng (Kokoro's fallback for a word its dictionary lacks) keeps its data
folder's path in 160 bytes: when the venv's is longer, it is reached through
a short link (or set ESPEAK_DATA_PATH to one yourself).
"""
import argparse
import atexit
import json
import os
import re
import shutil
import sys
import tempfile
import warnings

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, 'tools', 'vo')
LINES = os.path.join(WORK, 'lines.json')
TAKES = os.path.join(WORK, 'takes')
WORDS = os.path.join(WORK, 'words')

REPO = 'hexgrad/Kokoro-82M'
REVISION = 'f3ff3571791e39611d31c381e3a41a3af07b4987'
MODEL_ID = 'kokoro-82m-v1.0@' + REVISION[:7]
VOICE = 'am_fenrir'
SPEED = 0.78
SR = 24000
SEED = 0                # the model adds a little noise: the same take every run

# A word Kokoro says better spelt another way, or given its sounds outright
# in misaki's markup, [word](/sounds/). One word for one word, so the timing
# still lines up with the words on the board.
SAY_AS = {}

LONG_PAUSE = 1.0        # s between two words: worth a listen
CLIPPED = 0.999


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


def spoken(said):
    """The line as Kokoro is given it: SAY_AS applied, word by word."""
    if not SAY_AS:
        return said
    pat = re.compile(r'\b(%s)\b' % '|'.join(re.escape(w) for w in SAY_AS))
    return pat.sub(lambda m: SAY_AS[m.group(1)], said)


def note_of(entry):
    return dict(entry, spoken=spoken(entry['said']), voice_id='kokoro:' + VOICE,
                model_id=MODEL_ID, speed=SPEED)


def up_to_date(key, note):
    old = read_json(os.path.join(TAKES, key + '.json'))
    if not old or not os.path.isfile(os.path.join(TAKES, key + '.wav')) \
            or not os.path.isfile(os.path.join(WORDS, key + '.json')):
        return False
    return all(old.get(k) == note[k] for k in ('text', 'spoken', 'voice_id', 'model_id', 'speed'))


def short_espeak_path():
    if os.environ.get('ESPEAK_DATA_PATH'):
        return
    import espeakng_loader
    data = espeakng_loader.get_data_path()
    if len(data) < 120:
        return
    d = tempfile.mkdtemp(prefix='esd')
    os.symlink(data, os.path.join(d, 'd'))
    atexit.register(shutil.rmtree, d, True)
    os.environ['ESPEAK_DATA_PATH'] = os.path.join(d, 'd')


class Voice:
    def __init__(self):
        short_espeak_path()
        warnings.filterwarnings('ignore')
        import torch
        from huggingface_hub import hf_hub_download
        from kokoro import KModel, KPipeline

        def get(name):
            return hf_hub_download(REPO, name, revision=REVISION)
        self.torch = torch
        model = KModel(repo_id=REPO, config=get('config.json'), model=get('kokoro-v1_0.pth')).eval()
        self.pipe = KPipeline(lang_code=VOICE[0], repo_id=REPO, model=model)
        self.voice = self.pipe.load_voice(get('voices/%s.pt' % VOICE))
        # A word missing from Kokoro's dictionary is guessed by espeak: note
        # which, so it can be listened to (and put in SAY_AS if it is wrong).
        # Without espeak such a word is left out, and caught as not said.
        self.guessed = []
        fallback = self.pipe.g2p.fallback
        if fallback is not None:
            guessed = self.guessed

            class Noted:
                def __call__(self, token):
                    guessed.append(token.text)
                    return fallback(token)
            self.pipe.g2p.fallback = Noted()

    def say(self, text):
        """(samples, words [{text, start, end}], sounds, problems)."""
        self.torch.manual_seed(SEED)
        del self.guessed[:]
        audio, words, sounds, problems, off = [], [], [], [], 0.0
        for r in self.pipe(text, voice=self.voice, speed=SPEED):
            if r.audio is None:
                problems.append('a part of the line made no sound: "%s"' % r.graphemes)
                continue
            a = r.audio.detach().cpu().numpy().astype(np.float64).reshape(-1)
            sounds.append(r.phonemes)
            for tk in r.tokens or []:
                if not any(c.isalnum() for c in tk.text):
                    continue
                if not tk.phonemes:
                    problems.append('"%s" is not said' % tk.text)
                elif tk.text in self.guessed:
                    problems.append('"%s" was guessed as /%s/' % (tk.text, tk.phonemes))
                if tk.start_ts is None:
                    problems.append('"%s" has no timing' % tk.text)
                    continue
                words.append({'text': tk.text, 'start': round(tk.start_ts + off, 3),
                              'end': round(tk.end_ts + off, 3)})
            audio.append(a)
            off += len(a) / float(SR)
        if not audio:
            return None, [], '', problems + ['no sound at all']
        return np.concatenate(audio), words, ' '.join(sounds), problems


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--force', action='store_true', help='make every take again')
    ap.add_argument('keys', nargs='*', help='only these lines')
    args = ap.parse_args()

    entries = read_json(LINES, {}).get('lines', [])
    if not entries:
        sys.exit('no lines: run python3 tools/build_vo.py lines first')
    if args.keys:
        unknown = set(args.keys) - {e['key'] for e in entries}
        if unknown:
            sys.exit('not in lines.json: ' + ', '.join(sorted(unknown)))
        entries = [e for e in entries if e['key'] in args.keys]

    import soundfile as sf
    voice, made, kept, flagged, bad = None, 0, 0, [], 0
    total_words = total_speech = 0.0
    for e in entries:
        key, note = e['key'], note_of(e)
        if not args.force and up_to_date(key, note):
            kept += 1
            continue
        if voice is None:
            print('Kokoro %s, voice %s at %.2fx' % (MODEL_ID, VOICE, SPEED))
            voice = Voice()
        x, words, sounds, problems = voice.say(note['spoken'])
        if x is None or not words:
            bad += 1
            flagged.append((key, problems or ['no words']))
            continue
        peak = float(np.abs(x).max())
        if peak >= CLIPPED:
            problems.append('peaks at %.3f: clipped' % peak)
        pauses = [b['start'] - a['end'] for a, b in zip(words, words[1:])]
        if pauses and max(pauses) > LONG_PAUSE:
            problems.append('a %.1f s pause' % max(pauses))
        if any('not said' in p or 'no sound' in p for p in problems):
            bad += 1
        os.makedirs(TAKES, exist_ok=True)
        sf.write(os.path.join(TAKES, key + '.wav'), np.clip(x, -1, 1), SR, subtype='PCM_16')
        write_json(os.path.join(TAKES, key + '.json'), dict(note, sounds=sounds))
        write_json(os.path.join(WORDS, key + '.json'), words)
        span = words[-1]['end'] - words[0]['start']
        n = len(note['spoken'].split())
        total_words += n
        total_speech += span
        made += 1
        print('%-13s %5.2f s  %3.0f wpm  %s' % (key, len(x) / float(SR), 60 * n / max(span, 0.1), note['spoken']))
        if problems:
            flagged.append((key, problems))

    print('\n%d takes made, %d already up to date%s' % (
        made, kept, ', %.0f words a minute' % (60 * total_words / total_speech) if total_speech else ''))
    for key, problems in flagged:
        for p in problems:
            print('check %-13s %s' % (key, p))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
