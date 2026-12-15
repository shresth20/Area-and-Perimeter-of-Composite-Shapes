/* ==========================================================================
 * mascot.js -- Swifty, played from his sprite sheets
 * --------------------------------------------------------------------------
 * Swifty ships as uniform-grid sprite sheets, one sheet per clip, every
 * cell 512 x 512 with the bird's pivot at the same
 * place in every frame of every clip. So the end of `wave_stop` cuts to the
 * first frame of `talking` without the bird shifting a pixel -- which a GIF
 * could not do, and a GIF cannot be paused on a chosen frame either.
 *
 * The player is one element, a background image, and a background-position
 * written once per sprite frame:
 *
 *   background-size:     cols*100%  rows*100%     (the whole sheet, scaled)
 *   background-position: col/(cols-1)  row/(rows-1)  as percentages
 *
 * Percentages, so the same maths works at any size: the bird is large centre
 * stage at the start and small in the board's corner after, with one code
 * path.
 *
 * TIMING is read off a wall clock: the frame shown is the frame that SHOULD
 * be showing at performance.now(), not the next in a chain, so a janky frame
 * drops a sprite frame rather than stretching the clip.
 *
 * Clips come in threes -- a start played once, a loop held for as long as it
 * is wanted, a stop played once -- because cutting straight into a loop is
 * what makes a sprite character look like a sprite:
 *
 *   mascot.state('talking')   start clip, then the loop, held
 *   mascot.settle()           the stop clip, then back to the idle (blinking)
 *
 * The bird is decoration (aria-hidden): the line it says is the content.
 *
 * Load order: anywhere before js/swifty.js.
 * ========================================================================== */
(function (global) {
  'use strict';

  /* Swifty in his Christmas scarf and Santa hat: these sheets are built from
     the plain ones in source/art/swifty/ by tools/build_swifty_xmas.py
     (same clips, same grids, same pivot). Copy those back to
     assets/images/swifty/ and point BASE there to play him without the
     outfit. */
  var BASE = 'assets/images/swifty-xmas/';
  var SUFFIX = '.webp';
  var FPS = 20;                     /* the rate the sheets were rendered at */

  /* clip: [frames, cols, rows] -- measured off the sheets themselves */
  var SHEETS = {
    blinking:        [40, 7, 6],    /* the idle: what he does between lines */
    wave_start:      [ 7, 3, 3],
    waving:          [30, 6, 5],
    wave_stop:       [ 8, 3, 3],
    talk_start:      [ 3, 2, 2],
    talking:         [ 8, 3, 3],
    talk_stop:       [ 5, 3, 2],
    happy_start:     [ 7, 3, 3],
    happy:           [40, 7, 6],
    happy_stop:      [ 7, 3, 3],
    confused_start:  [ 7, 3, 3],
    confused:        [40, 7, 6],
    confused_stop:   [ 7, 3, 3],
    celebrate_start: [ 8, 3, 3],
    celebrating:     [50, 8, 7],
    celebrate_stop:  [10, 4, 3]
  };

  var STATES = {
    waving:      { start: 'wave_start',      loop: 'waving',      stop: 'wave_stop' },
    talking:     { start: 'talk_start',      loop: 'talking',     stop: 'talk_stop' },
    happy:       { start: 'happy_start',     loop: 'happy',       stop: 'happy_stop' },
    confused:    { start: 'confused_start',  loop: 'confused',    stop: 'confused_stop' },
    celebrating: { start: 'celebrate_start', loop: 'celebrating', stop: 'celebrate_stop' },
    idle:        { start: null,              loop: 'blinking',    stop: null }
  };

  /* The idle opens on its blink (frames 1-4). Frame 10 is the same open-eyed
     pose as frame 0 and as the last frame of every *_stop clip, so the idle
     is entered there: seamless, and the first blink falls a second and a
     half later instead of the instant he settles. */
  var IDLE_ENTRY = 10;
  var ENTRY = { blinking: IDLE_ENTRY };

  function url(clip) { return BASE + clip + SUFFIX; }

  /* ---- preloading -------------------------------------------------------
     The sheets are big decoded (the idle is 3584 x 3072), and a background
     switched to a sheet that is still loading paints nothing until it is:
     the bird would blink out. So a sheet is fetched AND decoded before the
     player ever switches to it (see play), and the Image is kept so the
     browser keeps it. A sheet that fails still settles -- a missing bird
     must never stop the lesson -- and the player then holds the frame it
     has. */
  var sheets = Object.create(null);     /* clip -> { img, ready, ok, promise } */
  function load(clip) {
    var s = sheets[clip];
    if (s) return s.promise;
    var img = new Image();
    s = sheets[clip] = { img: img, ready: false, ok: false, promise: null };
    s.promise = new Promise(function (resolve) {
      function done(ok) { s.ready = true; s.ok = ok; resolve(ok); }
      img.onload = function () {
        if (!img.decode) { done(true); return; }
        img.decode().then(function () { done(true); }, function () { done(true); });
      };
      img.onerror = function () { done(false); };
      img.src = url(clip);
    });
    return s.promise;
  }
  function preload(clips) {
    var list = (clips || Object.keys(SHEETS)).filter(function (c) { return SHEETS[c]; });
    return Promise.all(list.map(load));
  }

  /* ---- the player ------------------------------------------------------- */
  function create(opts) {
    var o = opts || {};
    var el = document.createElement('div');
    el.className = 'mascot';
    el.setAttribute('aria-hidden', 'true');

    var raf = 0;
    var cur = null;        /* { clip, frames, cols, rows, loop, from, live, blind, t0, onEnd } */
    var shown = -1;        /* the frame painted now */
    var state = null;      /* the STATES key being held */
    var entering = null;   /* state()'s promise while it holds */

    /* One cell, painted. Guarded on `shown`, so a 60 fps rAF touches the DOM
       only on the 20 frames a second that change. */
    function paint(index) {
      if (index === shown || !cur || !cur.live || cur.blind) return;
      shown = index;
      var col = index % cur.cols;
      var row = (index / cur.cols) | 0;
      el.style.backgroundPosition =
        (cur.cols > 1 ? (col * 100) / (cur.cols - 1) : 0) + '% ' +
        (cur.rows > 1 ? (row * 100) / (cur.rows - 1) : 0) + '%';
    }

    function tick() {
      if (!cur) { raf = 0; return; }
      if (!cur.live) { raf = requestAnimationFrame(tick); return; }
      var n = Math.floor((performance.now() - cur.t0) / (1000 / FPS));
      if (n >= cur.frames && !cur.loop) {
        paint(cur.frames - 1);                 /* rest on the last frame */
        var done = cur.onEnd;
        cur.onEnd = null;
        raf = 0;
        if (done) done();
        return;
      }
      paint(cur.loop ? (cur.from + n) % cur.frames : Math.min(n, cur.frames - 1));
      raf = requestAnimationFrame(tick);
    }

    /* The clip's sheet on the bird, on its first frame, in one go -- only
       ever once it is decoded, so no frame shows a sheet it cannot paint. */
    function goLive(c) {
      c.live = true;
      c.t0 = performance.now();
      shown = -1;
      var s = sheets[c.clip];
      if (s && !s.ok) { c.blind = true; return; }
      el.style.backgroundImage = 'url("' + url(c.clip) + '")';
      el.style.backgroundSize = (c.cols * 100) + '% ' + (c.rows * 100) + '%';
      paint(c.loop ? c.from : 0);
    }

    /* One clip. A one-shot resolves on its last frame; a loop as soon as it
       is running. vars: loop, hold (stay on the last frame), from. */
    function play(clip, vars) {
      var v = vars || {};
      var sheet = SHEETS[clip];
      if (!sheet) return Promise.resolve();
      /* the loop already playing carries on: a restart would snap it back */
      if (v.loop && cur && cur.loop && cur.clip === clip) return Promise.resolve();

      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      /* a one-shot cut short still has someone waiting on it: settle it */
      if (cur && cur.onEnd) { var cut = cur.onEnd; cur.onEnd = null; cut(); }

      var c = cur = {
        clip: clip, frames: sheet[0], cols: sheet[1], rows: sheet[2],
        loop: !!v.loop,
        from: v.loop ? ((v.from != null ? v.from : ENTRY[clip]) | 0) % sheet[0] : 0,
        live: false, blind: false, t0: 0, onEnd: null
      };
      var s = sheets[clip];
      if (s && s.ready) goLive(c);
      else load(clip).then(function () { if (cur === c && !c.live) goLive(c); });

      if (v.loop) {
        raf = requestAnimationFrame(tick);
        return Promise.resolve();
      }
      return new Promise(function (resolve) {
        c.onEnd = resolve;
        raf = requestAnimationFrame(tick);
      }).then(function () {
        /* a one-shot nothing follows would freeze -- and a frozen
           character reads as a crash */
        if (v.hold !== true && cur === c) idle();
      });
    }

    /* A state: its start clip once, then its loop held. Asked for the state
       it is already in, it carries on rather than starting over mid-line. */
    function enter(name) {
      var s = STATES[name];
      if (!s) return Promise.resolve();
      if (state === name && entering) return entering;
      state = name;
      var run = s.start ? play(s.start, { hold: true }) : Promise.resolve();
      var mine = entering = run.then(function () {
        if (entering !== mine) return null;     /* something else took over */
        return play(s.loop, { loop: true });
      });
      return mine;
    }

    /* The state left (its stop clip once) and the idle taken up again. A
       stop cut short by the next line hands over to that line, not to the
       idle. */
    function settle() {
      var s = STATES[state];
      state = null;
      entering = null;
      if (!s || !s.stop) return idle();
      var run = play(s.stop, { hold: true });
      var c = cur;
      return run.then(function () { if (cur === c) return idle(); });
    }

    /* Idempotent: an idle already playing plays on. */
    function idle() {
      state = 'idle';
      entering = null;
      return play('blinking', { loop: true });
    }

    function stop() {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (cur && cur.onEnd) { var cut = cur.onEnd; cur.onEnd = null; cut(); }
      cur = null;
      state = null;
      entering = null;
    }

    function placeIn(slot) { if (slot && el.parentNode !== slot) slot.appendChild(el); }

    if (o.slot) placeIn(o.slot);
    if (o.idle !== false) idle();

    return {
      el: el,
      play: play,
      state: enter,
      settle: settle,
      idle: idle,
      stop: stop,
      placeIn: placeIn,
      current: function () { return state; }
    };
  }

  global.Mascot = {
    FPS: FPS,
    SHEETS: SHEETS,
    STATES: STATES,
    IDLE_ENTRY: IDLE_ENTRY,
    url: url,
    load: load,
    preload: preload,
    create: create
  };
})(window);
