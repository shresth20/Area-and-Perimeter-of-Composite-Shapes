/* ==========================================================================
 * sound.js -- what the lesson sounds like: a sound for every step, and the
 * music under it
 * --------------------------------------------------------------------------
 * Every sound the game makes, apart from the voice, is asked for here by
 * what happened -- 'card', 'correct', 'tap' -- never by file. This file
 * picks the clip (one of a few takes, never the same one twice running),
 * its level, a touch of pitch so no two taps are quite the same tap, a
 * little pan toward where it happened on the board, and whether it may
 * sound at all:
 *   - not while Skip runs a page out, while the sound is muted, or while
 *     the tab is hidden;
 *   - not twice inside its own gate (two chips landing together: one
 *     sound), and not over a sound of its own family that matters as much
 *     (the board wiped and its cards cleared: one wipe);
 *   - not when MAX_VOICES are already sounding, unless it is feedback.
 *
 * The clips are made by tools/build_audio.py, synthesised from models of
 * wood, paper, graphite, glass, water, celesta, marimba, kalimba and sleigh
 * bells: no recordings, no online service. The music is one 96-second loop
 * (felt piano, celesta, strings, bells), streamed.
 *
 *   Sound.cue(name, o)     a one-shot. o: el (pans toward it), volume (x),
 *                          rate (x), file (one take by name)
 *   Sound.note(i, n)       the i-th of n things counted, from 1: a marimba
 *                          climbing to the key's high note as the last lands
 *   Sound.held(name, s)    a held sound ('pencil', 'drag') for at most s
 *                          seconds -> { stop(fade), level(v, s), live() }
 *   Sound.drag(x, y, kind) a piece moving under a finger, louder as it goes
 *                          faster -- kind 'pencil' for a line drawn with a
 *                          finger; Sound.dragEnd() -- or a moment's
 *                          stillness -- ends it. Nobody needs to call these
 *                          for the lesson's own drags: anything wearing
 *                          .is-lifted is heard picked up and slid.
 *   Sound.press()          a control pressed (Beats.sfx('click')): heard as
 *                          what that control does -- Play is the start
 *                          chime and the music, the rest a tap
 *   Sound.cheer()          a scene done; the lesson's last one is the finale
 *   Sound.hush(fade)       every effect stopped: a Replay, a jump
 *   Sound.ringing()        ms a right / wrong sound still has to ring
 *   Sound.urls()           every clip, to fetch before the lesson starts
 *   Sound.music.start()    the music, faded in (from the Play press)
 *   Sound.music.on(v)      the music on or off, remembered (maths.music);
 *                          there is no button for it on screen
 *
 * The music sits under everything: lowered while the voice speaks (told by
 * GameAudio.onVoice) and under a celebration, and paused while the tab is
 * hidden.
 *
 * Load order: js/audio.js -> js/motion.js -> js/flow.js -> js/sound.js ->
 * js/animations.js
 * ========================================================================== */
var Sound = (function (global) {
  'use strict';

  var A = global.GameAudio;
  var doc = global.document;
  var DIR = 'assets/audio/sfx/';
  var MUSIC_URL = 'assets/audio/music/snowfall.webm';
  var MUSIC_KEY = 'maths.music';

  var MAX_VOICES = 10;        /* effects sounding at once */
  var PAN_SPREAD = 0.3;       /* a sound at the window's edge pans this far */
  /* The balance, measured on a mix of a real run: the music's bed sits about
     7 dB under the everyday effects (a card, a tick: ~ -22 dB K at their
     loudest 50 ms), the right-answer chimes ~5 dB over those. */
  var SFX_LEVEL = 1.0;        /* the effects bus */
  var MUSIC_LEVEL = 0.3;      /* the music bus, while nobody speaks */
  var UNDER_VOICE = 0.45;     /* x the music while the voice speaks */
  var UNDER_PARTY = 0.32;     /* x the music under a celebration */
  var VOICE_HOLD = 450;       /* ms after a line before the music comes back */
  var MUSIC_FADE_IN = 3.5;    /* s */
  var DRAG_FULL = 1.3;        /* px a ms: a drag this fast is at full level */
  var DRAG_STILL = 180;       /* ms without a move before the drag sound lets go */
  var HUSH_SPARE = 150;       /* ms: a sound this new survives a hush (the press that asked for it) */

  function now() { return global.performance ? global.performance.now() : Date.now(); }
  function files(stem, n) {
    var a = [];
    for (var i = 1; i <= n; i++) a.push(stem + '-' + i);
    return a;
  }

  /* ---- the cues ---------------------------------------------------------------
     f: the takes; v: level; j: pitch jitter, semitones either way (none on
     the tuned ones, so they stay in the music's key); g: gate, ms; fam: its
     family -- one sound of a family at a time, within the family's gate,
     unless a higher one (p) takes over; p: priority -- 2 and up is never
     refused for room; duck: ms the music is lowered under it. */
  var CUES = {
    /* hands on things: wood, a fingernail, paper */
    tap:         { f: files('tap', 3),       v: 0.55, j: 0.5,  g: 70 },
    pop:         { f: files('tap', 3),       v: 0.32, j: 1.2,  g: 60 },
    /* a length's number popping in beside its side, once the side is drawn:
       a real pop (air, then a hollow ringing up onto a note of the key) */
    'pop-in':    { f: files('pop', 3),       v: 0.6,  j: 0,    g: 90,  p: 2 },
    tick:        { f: ['tick'],              v: 0.4,  j: 0.8,  g: 45 },
    flip:        { f: ['flip'],              v: 0.5,  j: 0.4,  g: 120 },
    grab:        { f: ['grab'],              v: 0.6,  j: 0.6,  g: 90 },
    snap:        { f: ['snap'],              v: 0.7,  j: 0.3,  g: 150, fam: 'click', p: 2 },
    slide:       { f: files('slide', 2),     v: 0.5,  j: 0.5,  g: 200 },
    lift:        { f: ['lift'],              v: 0.6,  j: 0.3,  g: 400 },
    skip:        { f: ['skip'],              v: 0.6,  j: 0.4,  g: 250, p: 2 },
    whoosh:      { f: files('whoosh', 2),    v: 0.42, j: 0.6,  g: 60 },
    /* cards and the board */
    card:        { f: files('card', 3),      v: 0.45, j: 0.6,  g: 80,  fam: 'arrive' },
    deal:        { f: files('deal', 3),      v: 0.42, j: 0.7,  g: 55 },
    'card-out':  { f: files('card-out', 2),  v: 0.38, j: 0.5,  g: 150, fam: 'away' },
    wipe:        { f: files('wipe', 2),      v: 0.45, j: 0.4,  g: 300, fam: 'away', p: 1 },
    'page-turn': { f: files('page-turn', 2), v: 0.55, j: 0.3,  g: 500, fam: 'away', p: 2 },
    /* pencil and paint */
    swipe:       { f: files('swipe', 3),     v: 0.38, j: 0.6,  g: 70 },
    write:       { f: files('write', 3),     v: 0.4,  j: 0.5,  g: 110 },
    dots:        { f: ['dots'],              v: 0.42, j: 0.4,  g: 300 },
    wash:        { f: files('wash', 2),      v: 0.45, j: 0.5,  g: 250 },
    brush:       { f: ['brush'],             v: 0.5,  j: 0.3,  g: 600 },
    /* a line made that cuts: heard as the cut, not as a snap and a cut */
    snip:        { f: ['snip'],              v: 0.7,  j: 0.3,  g: 250, fam: 'click', p: 3 },
    /* water and glass: a point, a part lit */
    drop:        { f: files('drop', 2),      v: 0.5,  j: 0.9,  g: 80 },
    /* a part lit as its words light: the glass, not the celesta's reward */
    glow:        { f: files('glow', 3),      v: 0.4,  j: 0,    g: 500, fam: 'shine', p: 1 },
    sparkle:     { f: files('sparkle', 2),   v: 0.48, j: 0,    g: 600, fam: 'shine' },
    burst:       { f: ['burst'],             v: 0.5,  j: 0.3,  g: 250 },
    /* the tuned ones */
    note:        { f: files('note', 8),      v: 0.6,  j: 0,    g: 0,   p: 2 },
    correct:     { f: files('correct', 2),   v: 0.85, j: 0,    g: 300, fam: 'answer', p: 3 },
    wrong:       { f: files('wrong', 2),     v: 0.7,  j: 0,    g: 300, fam: 'answer', p: 3 },
    ready:       { f: ['ready'],             v: 0.42, j: 0,    g: 600 },
    hint:        { f: ['hint'],              v: 0.38, j: 0,    g: 3000 },
    tag:         { f: ['tag'],               v: 0.55, j: 0,    g: 1500, p: 2 },
    start:       { f: ['start'],             v: 0.85, j: 0,    g: 2000, p: 3, duck: 2600 },
    celebrate:   { f: ['celebrate'],         v: 0.85, j: 0,    g: 1500, fam: 'party', p: 3, duck: 3200 },
    finale:      { f: ['finale'],            v: 0.9,  j: 0,    g: 3000, fam: 'party', p: 4, duck: 4200 }
  };
  var FAMILY_GATE = { arrive: 60, away: 260, click: 200, shine: 600, answer: 250, party: 1500 };
  /* a sound taken over this soon after it was asked for has not been heard
     yet: it is cut, not faded, so its attack never sounds under the new one */
  var UNHEARD = 40;
  /* the held ones: len is the clip's length (s), to start it anywhere in it */
  var HELD = {
    pencil: { f: 'pencil-loop', v: 0.34, len: 3.4 },
    drag:   { f: 'drag-loop',   v: 0.6,  len: 2.4 }
  };
  /* how long a right or a wrong is heard ringing (Beats.ringing) */
  var RING = { correct: 650, wrong: 650 };
  /* the marimba's bars: D5 E5 F#5 A5 B5 D6 E6 F#6; the count ends on D6 */
  var LADDER = 8, TOP = 5;

  /* ---- may it sound -------------------------------------------------------- */
  function hushed() {
    var F = global.Flow, M = global.Motion;
    return !A || doc.hidden ||
      !!(F && F.isFast && F.isFast()) ||
      !!(M && M.isMuted && M.isMuted());
  }
  function sceneNow() { return global.Flow && global.Flow.token ? global.Flow.token() : 0; }

  /* Toward where it happened: the middle of the window is the middle. */
  function panOf(el) {
    var e = el && el.length != null && !el.getBoundingClientRect ? el[0] : el;
    if (!e || !e.getBoundingClientRect) return 0;
    var r = e.getBoundingClientRect();
    if (!r.width && !r.height) return 0;
    var w = global.innerWidth || 1;
    var x = (r.left + r.width / 2) / w * 2 - 1;
    return Math.max(-1, Math.min(1, x)) * PAN_SPREAD;
  }
  function rateOf(c, o) {
    var semis = c.j ? (Math.random() * 2 - 1) * c.j : 0;
    return Math.pow(2, semis / 12) * (o.rate || 1);
  }
  /* one of its takes, never the one just heard */
  function pick(c) {
    var n = c.f.length;
    if (n < 2) return c.f[0];
    var i;
    do { i = Math.floor(Math.random() * n); } while (i === c.last);
    c.last = i;
    return c.f[i];
  }

  /* ---- one-shots -------------------------------------------------------------- */
  var lastAt = Object.create(null);     /* cue -> when it last sounded */
  var fam = Object.create(null);        /* family -> { at, p, h } */
  var sounding = new Map();             /* handle -> when it started */
  var rang = Object.create(null);

  function cue(name, opts) {
    var o = opts || {};
    var c = CUES[name];
    if (!c || hushed()) return null;
    var t = now();
    if (c.g && t - (lastAt[name] || -1e9) < c.g) return null;
    var p = c.p || 0;
    var f = c.fam ? fam[c.fam] : null;
    if (f && t - f.at < FAMILY_GATE[c.fam]) {
      if (p <= f.p) return null;
      if (f.h) f.h.stop(t - f.at < UNHEARD ? 0 : 0.06);   /* a bigger one of its kind takes over */
    }
    if (sounding.size >= MAX_VOICES && p < 2) return null;
    lastAt[name] = t;
    var h = A.play(DIR + (o.file || pick(c)) + '.webm', {
      bus: 'sfx',
      keep: true,
      volume: c.v * (o.volume == null ? 1 : o.volume),
      rate: rateOf(c, o),
      pan: o.el ? panOf(o.el) : (o.pan || 0)
    });
    sounding.set(h, t);
    h.done.then(function () { sounding.delete(h); });
    if (c.fam) fam[c.fam] = { at: t, p: p, h: h };
    if (RING[name]) rang[name] = t;
    if (c.duck) music.duck(c.duck);
    return h;
  }

  /* The i-th of n (from 1). Up to 8 climb evenly to the top; a long count
     in threes climbs three bars at a time, each three a step higher. */
  function note(i, n, opts) {
    n = Math.max(1, n | 0);
    i = Math.max(1, Math.min(n, i | 0));
    var k;
    if (n === 1) k = TOP;
    else if (n > LADDER && n % 3 === 0) {
      var g = Math.floor((i - 1) / 3), j = (i - 1) % 3;
      k = Math.round(g * (TOP - 2) / (n / 3 - 1)) + j;
    } else k = Math.round((i - 1) * TOP / (n - 1));
    k = Math.max(0, Math.min(LADDER - 1, k));
    var o = {};
    for (var key in opts || {}) o[key] = opts[key];
    o.file = 'note-' + (k + 1);
    return cue('note', o);
  }

  /* ---- held sounds ------------------------------------------------------------ */
  var QUIET = { stop: function () {}, level: function () {}, live: function () { return false; } };
  var holds = new Set();
  var watchTimer = 0;

  function release(rec, fade) {
    if (!holds.has(rec)) return;
    holds.delete(rec);
    rec.h.stop(fade);
  }
  /* A held sound ends on its own when its scene does, when Skip comes,
     when its time is up, or (o.still) when nobody has moved it for that
     long: a stroke whose timeline was killed can never leave it running. */
  function watch() {
    if (watchTimer) return;
    watchTimer = global.setInterval(function () {
      var t = now(), scene = sceneNow(), off = hushed();
      holds.forEach(function (rec) {
        if (off || rec.scene !== scene || t > rec.until || (rec.still && t - rec.seen > rec.still)) release(rec, 0.1);
      });
      if (!holds.size) { global.clearInterval(watchTimer); watchTimer = 0; }
    }, 50);
  }
  function held(name, seconds, opts) {
    var o = opts || {};
    var L = HELD[name];
    if (!L || hushed()) return QUIET;
    var gain = o.volume == null ? 1 : o.volume;
    var h = A.play(DIR + L.f + '.webm', {
      bus: 'sfx', keep: true, loop: true,
      volume: L.v * gain,
      from: Math.random() * L.len,       /* never the same stretch of it twice */
      fadeIn: o.fadeIn == null ? 0.04 : o.fadeIn,
      rate: o.rate || 1,
      pan: o.el ? panOf(o.el) : 0
    });
    var t = now();
    var rec = { h: h, scene: sceneNow(), until: t + (seconds > 0 ? seconds : 30) * 1000, still: o.still || 0, seen: t };
    holds.add(rec);
    watch();
    return {
      stop: function (fade) { release(rec, fade == null ? 0.12 : fade); },
      level: function (v, s) {
        if (!holds.has(rec)) return;
        rec.seen = now();
        h.volume(L.v * v, s == null ? 0.06 : s);
      },
      live: function () { return holds.has(rec); }
    };
  }

  /* ---- a piece under a finger ----------------------------------------------------
     Friction: heard only while it moves, louder the faster. Positions in any
     one unit (screen px), read a move at a time. kind: the held sound it
     makes -- 'drag' (a piece slid along, the default) or 'pencil' (a line
     drawn with a finger). */
  var dragging = QUIET, dragKind = 'drag', dragLast = null, dragLevel = 0;
  function drag(x, y, kind) {
    var k = HELD[kind] ? kind : 'drag';
    if (k !== dragKind) {
      dragging.stop(0.05);
      dragging = QUIET;
      dragKind = k;
    }
    var t = now();
    var speed = 0;
    if (dragLast) {
      var dt = Math.max(8, t - dragLast.t);
      speed = Math.sqrt((x - dragLast.x) * (x - dragLast.x) + (y - dragLast.y) * (y - dragLast.y)) / dt;
    }
    dragLast = { x: x, y: y, t: t };
    dragLevel = dragLevel * 0.65 + Math.sqrt(Math.min(1, speed / DRAG_FULL)) * 0.35;
    if (!dragging.live()) {
      if (dragLevel < 0.05) return;
      dragging = held(k, 30, { volume: 0, fadeIn: 0, still: DRAG_STILL });
    }
    dragging.level(dragLevel, 0.07);
  }
  function dragEnd() {
    dragging.stop(0.08);
    dragging = QUIET;
    dragLast = null;
    dragLevel = 0;
  }

  /* A piece carried: every draggable thing in the lesson -- a name in the
     tray (pages.js), the square (comp.js) -- wears .is-lifted while a finger
     holds it, and only once its activity has taken the press. Watched here,
     so every drag sounds alike: picked up, friction while it moves, and the
     answer's own sound when it is let go. */
  var carried = null;
  function lifted(el) {
    if (carried === el) return;
    carried = el;
    dragLast = null;
    cue('grab', { el: el });
  }
  function dropped() {
    carried = null;
    dragEnd();
  }
  function watchLifts(root) {
    if (!root || !global.MutationObserver) return;
    new global.MutationObserver(function (list) {
      list.forEach(function (m) {
        var el = m.target;
        var was = (' ' + (m.oldValue || '') + ' ').indexOf(' is-lifted ') >= 0;
        var now = !!(el.classList && el.classList.contains('is-lifted'));
        if (now && !was) lifted(el);
        else if (was && !now && carried === el) dropped();
      });
    }).observe(root, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    global.addEventListener('pointermove', function (ev) {
      if (carried) drag(ev.clientX, ev.clientY);
    }, true);
  }

  /* ---- presses ---------------------------------------------------------------------
     The pages ask for a 'click' as a control is pressed. Which control it
     was is seen on its way down (capture), and a press is heard as what it
     does. */
  var PRESSES = { welcomePlay: 'start' };
  var PRESSED = Object.keys(PRESSES).map(function (id) { return '#' + id; }).join(', ');
  var pressed = null, pressTimer = 0;
  doc.addEventListener('click', function (ev) {
    if (ev.isTrusted === false) return;
    var t = ev.target && ev.target.closest ? ev.target.closest(PRESSED) : null;
    if (!t) return;
    pressed = PRESSES[t.id];
    global.clearTimeout(pressTimer);
    pressTimer = global.setTimeout(function () { pressed = null; }, 0);   /* this press only */
  }, true);
  function press() {
    var what = pressed || 'tap';
    pressed = null;
    if (what === 'start') return start();
    return cue(what);
  }
  /* Play: the chime, and the music comes in under it. */
  function start() {
    var h = cue('start');
    music.start();
    warmAll();
    return h;
  }
  var sceneName = '';
  function cheer() { return cue(sceneName === 'the end' ? 'finale' : 'celebrate'); }

  /* Everything still sounding stopped (a Replay, a jump), save the press
     that asked for it. */
  function hush(fade) {
    var f = fade == null ? 0.2 : fade, t = now();
    sounding.forEach(function (at, h) { if (t - at > HUSH_SPARE) { h.stop(f); sounding.delete(h); } });
    holds.forEach(function (rec) { release(rec, f); });
    carried = null;
    dragEnd();
    music.unduck();
  }

  function ringing() {
    var t = now(), left = 0;
    Object.keys(RING).forEach(function (k) {
      if (rang[k]) left = Math.max(left, rang[k] + RING[k] - t);
    });
    return left;
  }

  function urls() {
    var seen = Object.create(null), out = [];
    function add(f) { var u = DIR + f + '.webm'; if (!seen[u]) { seen[u] = true; out.push(u); } }
    Object.keys(CUES).forEach(function (k) { CUES[k].f.forEach(add); });
    Object.keys(HELD).forEach(function (k) { add(HELD[k].f); });
    return out;
  }
  /* Decoded ahead, a few at a time, so not even the first tap waits. */
  var warmed = false;
  function warmAll() {
    if (warmed || !A || !A.warm) return;
    warmed = true;
    var list = urls();
    (function next() {
      var u = list.shift();
      if (!u) return;
      A.warm(u);
      global.setTimeout(next, 25);
    })();
  }

  /* ---- the music ------------------------------------------------------------------ */
  var music = (function () {
    var s = null, started = false, on = true;
    var voice = 1, party = 1, voiceTimer = 0, partyTimer = 0;
    try { on = global.localStorage.getItem(MUSIC_KEY) !== '0'; } catch (e) { /* private mode */ }

    function stream() {
      if (!s && A && A.stream) s = A.stream(MUSIC_URL, { bus: 'music', volume: 1 });
      return s;
    }
    function level(seconds) {
      if (A) A.bus('music', MUSIC_LEVEL * Math.min(voice, party), seconds || 0);
    }
    /* refused (no tap has reached it yet): the next tap starts it */
    function retry() {
      var types = ['pointerdown', 'keydown', 'touchend'];
      function again(ev) {
        if (ev && ev.isTrusted === false) return;
        types.forEach(function (ty) { global.removeEventListener(ty, again, true); });
        if (started && on && !doc.hidden && s && !s.playing()) play(1.2);
      }
      types.forEach(function (ty) { global.addEventListener(ty, again, true); });
    }
    function play(fade) {
      var st = stream();
      if (!st) return;
      var p = st.play(fade);
      if (p && p.catch) p.catch(function (err) { if (err && err.name === 'NotAllowedError') retry(); });
    }
    function start() {
      if (started) return;
      started = true;
      level(0);
      if (on && !doc.hidden) play(MUSIC_FADE_IN);
    }
    function setOn(v) {
      on = !!v;
      try { global.localStorage.setItem(MUSIC_KEY, on ? '1' : '0'); } catch (e) { /* private mode */ }
      if (!started) return;
      if (on) play(1.2);
      else if (s) s.pause(0.6);
    }
    /* under the voice: down at once, back up a moment after the line ends */
    function heard(talking) {
      global.clearTimeout(voiceTimer);
      if (talking) { voice = UNDER_VOICE; level(0.25); return; }
      voiceTimer = global.setTimeout(function () { voice = 1; level(1.2); }, VOICE_HOLD);
    }
    function duck(ms) {
      party = UNDER_PARTY;
      level(0.3);
      global.clearTimeout(partyTimer);
      partyTimer = global.setTimeout(function () { party = 1; level(1.8); }, ms);
    }
    function unduck() {
      global.clearTimeout(partyTimer);
      if (party !== 1) { party = 1; level(0.6); }
    }
    function shown() {
      if (!started || !s) return;
      if (doc.hidden) s.pause(0.15);
      else if (on) play(1.0);
    }

    if (A && A.onVoice) A.onVoice(heard);
    doc.addEventListener('visibilitychange', shown);

    return {
      start: start,
      on: function (v) { if (arguments.length) setOn(v); return on; },
      duck: duck,
      unduck: unduck,
      playing: function () { return !!(s && s.playing()); }
    };
  })();

  if (A) {
    A.bus('sfx', SFX_LEVEL, 0);
    A.bus('music', MUSIC_LEVEL, 0);
  }

  /* After every script has run: the pages watched -- the scene's name (the
     last one cheers with the finale), and a new run (Replay, a jump) hushes
     what the last one left ringing. */
  function hook() {
    watchLifts(doc.getElementById('lesson') || doc.body);
    var P = global.Pages;
    if (!P) return;
    if (P.onLevel) P.onLevel(function (w) {
      sceneName = w && w.name || '';
      /* the lesson is under way however it was started: the music with it */
      if (P.started && P.started()) music.start();
    });
    var before = P.beforeRun;
    P.beforeRun = function () {
      /* a run after the first (the first is Play's, its chime still ringing) */
      if (P.started && P.started()) hush(0.25);
      if (typeof before === 'function') return before.apply(this, arguments);
    };
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', hook);
  else global.setTimeout(hook, 0);

  return {
    cue: cue,
    note: note,
    held: held,
    drag: drag,
    dragEnd: dragEnd,
    press: press,
    start: start,
    cheer: cheer,
    hush: hush,
    ringing: ringing,
    urls: urls,
    music: music
  };
})(window);
