#!/usr/bin/env python3
"""Regenerate locales/locales.js from locales/locales.json, and list the
voice-over clips that exist.

    python3 tools/build_locales.py

Every spoken line has a key in locales.json ("en"), and its clip, once
recorded, goes in assets/VO/en/<key>.webm. This script looks in that folder
and writes voiceOver.en.files = { "<key>": "<key>.webm", ... } for every clip
whose key is a line in the locale, so the game plays it (i18n.js only plays
clips listed there; a line without one is typed at the Typer's pace). It
warns about clips whose name matches no key.

A clip made by tools/build_vo.py is listed only while its line still has
the words it was recorded from (tools/vo/clips.json keeps them): a line
edited since is typed, silently, rather than heard saying something the
board no longer shows -- until it is recorded again. Its cues go with it.
voiceOver.en.rev follows the clips themselves, so a browser never plays a
cached clip that has since been replaced.

Then it writes locales/locales.js, the copy i18n.js reads when the game is
opened from file:// (where the JSON cannot be fetched):

    window.GAME_LOCALES=<the JSON>;

Run it after editing locales.json or adding clips. Its output is committed,
so the game never needs it to play.
"""
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSON_PATH = os.path.join(ROOT, 'locales', 'locales.json')
JS_PATH = os.path.join(ROOT, 'locales', 'locales.js')
VO_DIR = os.path.join(ROOT, 'assets', 'VO', 'en')
MANIFEST = os.path.join(ROOT, 'tools', 'vo', 'clips.json')


def load():
    with open(JSON_PATH, encoding='utf-8') as f:
        return json.load(f)


def manifest():
    """What tools/build_vo.py made each clip from: { key: { text, ... } }."""
    if not os.path.isfile(MANIFEST):
        return {}
    with open(MANIFEST, encoding='utf-8') as f:
        return json.load(f)


def list_clips(data, warn=True):
    """voiceOver.en's files, cues and rev, from the clips in assets/VO/en:
    every clip whose key is a line, unless its line has changed since it was
    recorded. Returns (listed, stale, stray)."""
    lines = data.get('en', {})
    made = manifest()
    clips, stale, stray = {}, [], []
    if os.path.isdir(VO_DIR):
        for name in sorted(os.listdir(VO_DIR)):
            key, ext = os.path.splitext(name)
            if ext.lower() != '.webm':
                continue
            if key not in lines:
                stray.append(name)
            elif key in made and made[key].get('text') != lines[key]:
                stale.append(key)
            else:
                clips[key] = name

    vo = data.setdefault('voiceOver', {}).setdefault('en', {})
    vo.setdefault('dir', 'assets/VO/en/')
    vo['files'] = clips
    vo['cues'] = {k: v for k, v in sorted(vo.get('cues', {}).items()) if k in clips}
    h = hashlib.sha1()
    for key in sorted(clips):
        with open(os.path.join(VO_DIR, clips[key]), 'rb') as f:
            h.update(key.encode('utf-8') + b'\0' + hashlib.sha1(f.read()).digest())
    vo['rev'] = h.hexdigest()[:8] if clips else vo.get('rev', '1')

    if warn:
        for name in stray:
            print('warning: assets/VO/en/%s matches no key' % name, file=sys.stderr)
        for key in stale:
            print('warning: "%s" has changed since it was recorded; its clip is not '
                  'played until it is recorded again' % key, file=sys.stderr)
    return clips, stale, stray


def dumps(data):
    """The JSON as it is kept: two-space indents, but each list of numbers (a
    line's cues) on one line of its own."""
    text = json.dumps(data, ensure_ascii=False, indent=2)
    return re.sub(r'\[\s+(-?\d+(?:,\s+-?\d+)*)\s+\]',
                  lambda m: '[' + re.sub(r',\s+', ', ', m.group(1)) + ']', text)


def save(data):
    """locales.json, and the locales.js copy of it."""
    with open(JSON_PATH, 'w', encoding='utf-8') as f:
        f.write(dumps(data))
        f.write('\n')
    with open(JS_PATH, 'w', encoding='utf-8') as f:
        f.write('window.GAME_LOCALES=')
        json.dump(data, f, ensure_ascii=False)
        f.write(';\n')


def main():
    data = load()
    clips, _, _ = list_clips(data)
    save(data)
    print('%d lines, %d clips listed' % (len(data.get('en', {})), len(clips)))


if __name__ == '__main__':
    main()
