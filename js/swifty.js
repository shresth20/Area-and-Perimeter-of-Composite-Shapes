/* ==========================================================================
 * swifty.js -- Swifty: the sled film, his hello, and his corner of the board
 * --------------------------------------------------------------------------
 * THE OPENING -- scene 'hello', the lesson's first, one beat at a time:
 *   1  the board is away; Swifty's sled film plays straight on the winter
 *      scene -- see-through, no card round it (js/intro-film.js, drawn on a
 *      canvas from a GSAP tween, so Skip lands its end and Replay restarts
 *      it): the reindeer pulls the sled in from past the window's left
 *      edge and slows to a stand; Swifty hops off and lands in the window's
 *      middle; the sled runs on and out past the window's right edge
 *   2  as he lands, the sprite-sheet Swifty takes the film's Swifty's place,
 *      on the same spot at the same size, at once -- no cross-fade
 *      (then, the sled gone, he grows to HELLO_GROW about his feet)
 *   3  he waves and says hello in a speech bubble over him, its tail
 *      pointing down at his hat, a sentence at a time
 *   4  he is gone: a little gather, and he shrinks away
 *   5  the board (the panel) comes in, and he pops up in its top-left corner
 *
 * THE CORNER -- every scene after:
 *   Swifty stands in the board's top-left corner (#perch), and every line he
 *   says is written in the speech tablet beside him: the board's header line
 *   (#prompt), restyled in css/swifty.css, its tail pointing at him. He talks
 *   while a line is said, is happy at a right answer ('yes'), confused at a
 *   wrong one ('no'), celebrates with the confetti, and blinks in between.
 *
 * THE END -- Swifty.finale(), from js/s7-summary.js: he glides from his
 *   corner to the middle of the panel and grows there, his tablet over him
 *   (its tail turned down at his hat), and Play again comes in under his
 *   feet. Any other scene puts him back in his corner at once.
 *
 * pages.js is hooked from outside, never edited:
 *   - Pages.kit.say / voiceOver / celebrate are wrapped for his moods;
 *   - the tablet shows itself while the header has a line in it (a
 *     MutationObserver on the line's ghost) and pops in as it opens;
 *   - Pages.onLevel puts the board up and Swifty in his corner, at once, for
 *     any scene that is not the opening -- so a jump from the page bar, or
 *     Play again, opens on a true board.
 *
 * Every wait is Flow's and every tween Motion's: Skip lands the opening in
 * its end state (the board up, Swifty in his corner), a replay kills it
 * clean, and reduced motion collapses it to its end.
 *
 * Load order: js/pages.js -> js/mascot.js -> js/intro-film.js -> js/swifty.js
 *             -> the sections (so the opening is the first scene)
 * ========================================================================== */
(function (global) {
  'use strict';

  var Pages = global.Pages, Flow = global.Flow, M = global.Motion, Beats = global.Beats;
  var Mascot = global.Mascot, Typer = global.Typer;
  if (!Pages || !Pages.addSection || !Mascot || !Flow || !M || !Typer) {
    console.error('swifty.js: load js/pages.js, js/typer.js and js/mascot.js first.');
    return;
  }
  var K = Pages.kit;
  var FILM = global.SledFilm || null;

  function T(k, r) { return global.T ? global.T(k, r) : k; }
  function $(id) { return document.getElementById(id); }
  function anim(a) { return Flow.anim(a); }
  function quiet(p) { if (p && p.catch) p.catch(function () {}); return p; }

  /* ---- where things stand ----------------------------------------------------
     The film's frame (#introShot: the film's 720 x 300, with the sled at
     rest) is placed on the window's snow by css/swifty.css, the landed
     Swifty's middle on the window's middle. The film's canvas (#introFilm)
     runs the window's whole width along it, so the sled can come in from
     past one edge and go out past the other. Swifty's cell is put over the
     film's own Swifty in the frame's percentages (FILM.swifty), so he stays
     on him at any window size. A sprite cell is 512 x 512; the bird's feet
     are 87.7% of the way down it and his middle 50.9% across, in every
     frame. */
  var FEET = 0.877, MID = 0.509;
  /* the film's Swifty, should the film's table be missing: his cell, in % */
  var NO_FILM_CELL = { x: 19.6, y: 41.1, size: 23.1 };
  var SLED_EDGE = 12;           /* film px: how far past the window's edge the sled starts and ends */
  var SLED_EASE = 1.6;          /* its way in, eased out to a stand: this hard */
  /* LxD review: too much empty space round him on the opening. Once he has
     landed and the sled has gone, he grows to this size (about his feet,
     so he stays on the snow) -- about the reference game's mascot. */
  var HELLO_GROW = 1.5;

  var BEAT = K.BEAT, SHORT = K.SHORT, LOOK = K.LOOK;
  var WELCOME_FADE = 150;       /* ms: the welcome page's last moment of fading out */
  var LOAD_CAP = 6000;          /* ms: the most the opening waits on its pictures */
  var CELEBRATE_MS = 2600;      /* a celebration with no line after it */
  var OUT_LEAD = 280;           /* a sentence leaves this long before the next is heard */
  var DPR_CAP = 2;

  /* the Swifty clips the lesson plays (the sheets are fetched as the page
     loads, behind the welcome page) */
  var CLIPS = ['blinking', 'happy_start', 'happy', 'happy_stop', 'wave_start', 'waving',
    'wave_stop', 'talk_start', 'talking', 'talk_stop', 'confused_start', 'confused',
    'confused_stop', 'celebrate_start', 'celebrating', 'celebrate_stop'];

  var dom = null;
  var mascot = null;
  var bubbleSay = null;
  var boardShown = false;

  /* ======================================================================
   * Pictures, fetched as soon as the page loads
   * ====================================================================== */
  var pages = [];
  function decoded(img) {
    return new Promise(function (resolve) {
      function done() { resolve(true); }
      if (img.complete && img.naturalWidth) {
        if (img.decode) img.decode().then(done, done); else done();
        return;
      }
      img.onload = function () { if (img.decode) img.decode().then(done, done); else done(); };
      img.onerror = function () { resolve(false); };
    });
  }
  if (FILM) {
    pages = FILM.pages.map(function (src) { var img = new Image(); img.src = src; return img; });
  }
  /* the opening needs the film and the idle; the rest may follow */
  var ready = Promise.all(pages.map(decoded).concat([Mascot.load('blinking'), Mascot.load('happy_start')]));
  Mascot.preload(CLIPS);

  /* ======================================================================
   * The film: two layers on one canvas the window's width
   * --------------------------------------------------------------------
   * tools/build_intro.py takes the GIF apart into steps of FILM.ms, each
   * with a cel for the SLED's layer (the reindeer and the sled, and Swifty
   * while he rides) and one for the SNOW's (Swifty once he has landed, and
   * the snow round him). The snow stays where the film put it; the sled is
   * drawn where its path has it: in from past the window's left edge, a
   * stand while Swifty hops off, and away past the right edge.
   * ====================================================================== */
  var film = { ctx: null, shown: '' };

  /* The film's frame on the canvas, in CSS px: where its left and top are,
     its scale (px per film px), and the canvas's own size. */
  function stage() {
    var c = dom.film.getBoundingClientRect(), s = dom.shot.getBoundingClientRect();
    return { w: c.width, h: c.height, x: s.left - c.left, y: s.top - c.top, k: s.width / FILM.w || 1 };
  }

  /* How far the sled is from its place at rest, `t` ms in, in film px: in
     from past the window's left edge, slowing to a stand (eased out: it is
     arriving); standing; then pulling away faster and faster (eased in: it
     is leaving -- the GIF's own start, fitted) till it is past the right. */
  function sledAt(t, st) {
    var arrive = FILM.arrive * FILM.ms, leave = FILM.leave * FILM.ms;
    if (t < arrive) {
      var far = st.x / st.k + FILM.rest.front + SLED_EDGE;
      return -far * Math.pow(1 - t / arrive, SLED_EASE);
    }
    if (t <= leave) return 0;
    var s = (t - leave) / 1000;
    return FILM.pull * s * s;
  }
  /* The film's length, ms: until the sled is past the window's right edge. */
  function filmLength(st) {
    var far = (st.w - st.x) / st.k - FILM.rest.back + SLED_EDGE;
    return FILM.leave * FILM.ms + Math.sqrt(Math.max(0, far) / FILM.pull) * 1000;
  }
  /* The sled's cel on step n: past its last, the run-off strides again. */
  function sledCel(n) {
    var s = FILM.sled, from = FILM.loop;
    if (n < s.length) return s[n];
    return s[from + (n - from) % (s.length - from)];
  }
  /* One cel, `along` film px to the right; false if its page is not in. */
  function drawCel(ctx, i, along) {
    var c = FILM.cels[i], img = pages[c[0]];
    if (!img || !img.complete || !img.naturalWidth) return false;
    ctx.drawImage(img, c[1], c[2], c[3], c[4], c[5] + along, c[6], c[3], c[4]);
    return true;
  }
  /* The film as it is `t` ms in (t < 0: blank), at the canvas's present
     size -- drawn only when that has changed. */
  function filmDraw(t) {
    var c = dom && dom.film;
    if (!c || !FILM) return;
    var st = stage();
    var dpr = Math.min(global.devicePixelRatio || 1, DPR_CAP);
    var w = Math.max(1, Math.round(st.w * dpr)), h = Math.max(1, Math.round(st.h * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; film.shown = ''; }
    var n = t < 0 ? -1 : Math.floor(t / FILM.ms);
    var along = n < 0 ? 0 : sledAt(t, st);
    var key = n < 0 ? 'blank' : [n, along.toFixed(2), st.x.toFixed(1), st.k.toFixed(4)].join(' ');
    if (key === film.shown) return;
    film.shown = key;
    var ctx = film.ctx || (film.ctx = c.getContext('2d'));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (n < 0) return;
    var s = st.k * dpr;
    ctx.setTransform(s, 0, 0, s, st.x * dpr, st.y * dpr);
    var snow = n < FILM.snow.length ? FILM.snow[n] : -1;
    var sled = sledCel(n);
    var ok = true;
    if (snow >= 0) ok = drawCel(ctx, snow, 0) && ok;
    if (sled >= 0) ok = drawCel(ctx, sled, along) && ok;
    if (!ok) film.shown = '';         /* a page not in yet: drawn again next frame */
  }

  /* The sprite Swifty, there at once over the film's Swifty -- on the
     idle's open-eyed entry frame, the film's own pose, so nothing jumps.
     Never a cross-fade: two half-seen birds let the snow show through. */
  var swiftyOn = false;
  function swiftyIn() {
    if (swiftyOn || !mascot) return;
    swiftyOn = true;
    mascot.stop();
    mascot.idle();
    M.set(mascot.el, { opacity: 1 });
  }

  /* The film from its first step to the sled gone, on one tween; Swifty's
     sprite takes over on the step he lands still. Skip lands the end, a
     replay kills it, reduced motion shows the end at once. */
  function playFilm() {
    if (!FILM) { swiftyIn(); return Promise.resolve(); }
    var hand = FILM.handoff * FILM.ms;
    var end = filmLength(stage());
    var clock = { t: 0 };
    filmDraw(0);
    var tw = M.to(clock, {
      t: end, duration: M.dur(end / 1000), ease: 'none',
      onUpdate: function () {
        if (clock.t >= hand) swiftyIn();
        filmDraw(clock.t);
      }
    });
    return anim(tw).then(function () { swiftyIn(); filmDraw(-1); });
  }

  /* ======================================================================
   * Sound
   * ====================================================================== */
  /* A sound by its cue name, from js/sound.js: it picks the take, pans it
     toward `el`, and keeps quiet under Skip, mute or a hidden tab. */
  function sfx(name, el, volume) {
    var S = global.Sound;
    if (!S || !S.cue) return;
    try { S.cue(name, { el: el, volume: volume }); }
    catch (e) { /* a missing sound is never a reason to stop */ }
  }

  /* ======================================================================
   * Placing Swifty
   * ====================================================================== */
  function cq(v) { return (Math.round(v * 1000) / 1000) + 'cqw'; }
  function pc(v) { return (Math.round(v * 1000) / 1000) + '%'; }

  /* His cell over the film's own Swifty once he has landed, in the film
     frame's percentages. */
  function slotOnFilm() {
    var c = NO_FILM_CELL;
    if (FILM && FILM.swifty) {
      var h = FILM.swifty;
      c = { x: h.x / FILM.w * 100, y: h.y / FILM.h * 100, size: h.size / FILM.w * 100 };
    }
    dom.slot.style.left = pc(c.x);
    dom.slot.style.top = pc(c.y);
    dom.slot.style.width = pc(c.size);
  }

  function onBoard() { return !!(mascot && dom && mascot.el.parentNode === dom.perch); }

  /* ======================================================================
   * The speech bubble and the speech tablet
   * ====================================================================== */
  var SVG = 'http://www.w3.org/2000/svg';
  /* A bubble's tail, pointing at Swifty: white inside, the bubble's gold
     edge round its two free sides. 'left' (the default): on the bubble's
     left side, for Swifty beside it. 'down': under the bubble, its tip
     14/40 of the way across, for Swifty below it -- the left one turned a
     quarter round and mirrored, so the two are the same shape. */
  var TAILS = {
    left: ['M41 4 C31 11 15 20 2 26 C15 27 29 30 41 34 Z',
           'M38 5.5 C29 12 15 20 2 26 C15 27 28 30 38 32.5'],
    down: ['M36 -1 C29 9 20 25 14 38 C13 25 10 11 6 -1 Z',
           'M34.5 2 C28 11 20 25 14 38 C13 25 10 12 7.5 2']
  };
  function addTail(box, dir) {
    dir = dir || 'left';
    if (box.querySelector('.say-tail--' + dir)) return;
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'say-tail say-tail--' + dir);
    svg.setAttribute('viewBox', '0 0 40 40');
    svg.setAttribute('aria-hidden', 'true');
    var fill = document.createElementNS(SVG, 'path');
    fill.setAttribute('class', 'say-tail__fill');
    fill.setAttribute('d', TAILS[dir][0]);
    var edge = document.createElementNS(SVG, 'path');
    edge.setAttribute('class', 'say-tail__edge');
    edge.setAttribute('d', TAILS[dir][1]);
    svg.appendChild(fill);
    svg.appendChild(edge);
    box.insertBefore(svg, box.firstChild);
  }

  /* The opening's bubble: popped in from its tail, shut back into it. */
  function bubbleIn() {
    var b = dom.bubble;
    b.hidden = false;
    var tl = M.timeline({ willChange: b, willChangeValue: 'transform, opacity' });
    tl.fromTo(b, { opacity: 0, scale: 0.55 },
      { opacity: 1, scale: 1, duration: M.dur(0.42), ease: 'back.out(1.5)' });
    tl.call(function () { if (Beats.pop) Beats.pop(); }, null, 0);
    return tl;
  }
  function bubbleOut() {
    var b = dom.bubble;
    var tl = M.timeline({ willChange: b, willChangeValue: 'transform, opacity', revert: bubbleShut });
    tl.to(b, { opacity: 0, scale: 0.7, duration: M.dur(0.24), ease: 'power2.in' });
    return tl;
  }
  function bubbleShut() {
    if (!dom) return;
    if (bubbleSay) bubbleSay.clear();
    shape.gen++;
    if (global.gsap) global.gsap.killTweensOf(dom.bubble, '--fw,--fh');
    dom.bubble.hidden = true;
    M.set([dom.bubble, dom.bubbleType], { clearProps: 'opacity,transform,filter' });
  }

  /* ---- the bubble's frame ----------------------------------------------------
     The bubble stands over Swifty, its tail pointing down at his hat. It
     hugs the words said so far: as wide as the sentence in it, as tall as
     the rows begun. It grows a row at a time, UPWARD (its foot, and the
     tail at Swifty's hat, stay put; the rows already in glide up to make
     room), just before each row's first word comes; from one sentence to
     the next it eases to the new one's shape, about the same middle. Its
     look -- the gold edge, the round corners, the cream, the shadows -- is
     a frame of nine pieces behind the words (css/swifty.css): the corners
     only move, the edges and the cream only stretch, so it changes size by
     transforms alone and its corners never stretch.
       The bubble's box is laid out the whole sentence's size and stood on
     its foot's middle (placeBubble). Four numbers on it, in board widths,
     so a resize keeps them: --bw, --bh, the box (the whole sentence), set
     at once; --fw, --fh, the frame (the rows begun), eased. The frame sits
     at the box's foot, centred; the words are lowered by --bh - --fh, so
     the rows begun are the ones in the frame. */
  var FRAME_PARTS = ['fill', 'top', 'bottom', 'left', 'right', 'tl', 'tr', 'bl', 'br'];
  var MORPH_S = 0.36;     /* s: from one sentence's shape to the next's */
  var GROW_S = 0.3;       /* s: a row opening */
  var GROW_LEAD = 140;    /* ms: a row opens this long before its first word */
  /* the sentence in the bubble: the frame's width, its height with each row
     begun, the row each word is on, the rows open so far (all in cqw) */
  var shape = { w: 0, h: [], row: [], shown: 0, gen: 0 };

  /* The frame, built the first time the bubble needs it. */
  function frameEl() {
    if (dom.frame) return dom.frame;
    var f = document.createElement('span');
    f.className = 'say-frame';
    f.setAttribute('aria-hidden', 'true');
    FRAME_PARTS.forEach(function (p) {
      var s = document.createElement('span');
      s.className = 'say-frame__' + p;
      f.appendChild(s);
    });
    dom.bubble.insertBefore(f, dom.bubble.firstChild);
    dom.bubble.classList.add('has-frame');
    dom.frame = f;
    return f;
  }

  /* The frame to a size, in cqw: eased there, or put there at once. The
     numbers live on the bubble, so its frame and its words both read them;
     only these two are ever stopped here, never the bubble's own pop. */
  function frameTo(w, h, secs, ease) {
    frameEl();
    var b = dom.bubble;
    if (!secs) {
      if (global.gsap) global.gsap.killTweensOf(b, '--fw,--fh');
      M.set(b, { '--fw': w, '--fh': h });
      return null;
    }
    return M.to(b, { '--fw': w, '--fh': h, duration: M.dur(secs), ease: ease, overwrite: 'auto' });
  }

  /* fn, run with the bubble laid out but unseen if it is shut: a shut
     bubble has no layout to fit a line to or to measure. */
  function unseen(fn) {
    var b = dom.bubble, was = b.hidden;
    if (was) { b.style.visibility = 'hidden'; b.hidden = false; }
    try { return fn(); }
    finally { if (was) { b.hidden = true; b.style.visibility = ''; } }
  }

  /* The sentence just laid out, row by row: the bubble's box (the whole
     sentence) less the rows still to come gives the frame's height with
     each row begun. Laid-out sizes, which a pop's scale never skews. */
  function takeShape() {
    var b = dom.bubble;
    var unit = dom.intro.clientWidth / 100 || 1;
    var words = dom.bubbleType.querySelector('.type .txt').children;
    var tops = [], row = [];
    for (var i = 0; i < words.length; i++) {
      var t = words[i].offsetTop;
      if (!tops.length || t > tops[tops.length - 1] + words[i].offsetHeight / 2) tops.push(t);
      row.push(tops.length - 1);
    }
    if (!tops.length) tops.push(0);
    var last = tops[tops.length - 1];
    shape.gen++;
    shape.w = b.offsetWidth / unit;
    shape.h = tops.map(function (t) { return (b.offsetHeight - (last - t)) / unit; });
    shape.row = row;
    shape.shown = 0;
    M.set(b, { '--bw': shape.w, '--bh': b.offsetHeight / unit });
  }

  /* Typer's word hook: word i is due in `wait` ms. If it starts a row not
     yet open, the frame opens that row just before it comes. */
  function rowAhead(i, el, wait) {
    var r = shape.row[i];
    if (!(r > shape.shown)) return;
    shape.shown = r;
    var g = shape.gen, h = shape.h[r];
    quiet(Flow.wait(wait - GROW_LEAD).then(function () {
      if (g === shape.gen) return anim(frameTo(shape.w, h, GROW_S, 'power3.out'));
    }));
  }

  /* The bubble over Swifty, wherever the film has left him: its foot's
     middle straight above his middle, its tail's tip just over his hat,
     and never past the window's top (`tall`: the bubble's height in px,
     once tallest has measured it). The point is set in board widths, as
     the bubble's own sizes are; the box stands on it by xPercent / yPercent
     (GSAP keeps those apart from the pop's scale), so a sentence of a new
     size stays on the same point. */
  var HAT = 0.09;          /* his hat's top, down his 512 px cell, in every frame */
  var TAIL_GAP = 3.1;      /* cqw from the bubble's foot to his hat: the tail, and a breath */
  function placeBubble(tall) {
    var box = dom.intro.getBoundingClientRect();
    var cell = dom.slot.getBoundingClientRect();
    var unit = box.width / 100;
    if (!unit || !cell.width) return;
    var foot = cell.top + HAT * cell.width - TAIL_GAP * unit;
    var ceiling = (global.innerHeight || box.bottom) * 0.03 + (tall || 0);
    dom.bubble.style.left = cq((cell.left + MID * cell.width - box.left) / unit);
    dom.bubble.style.top = cq((Math.max(foot, ceiling) - box.top) / unit);
    M.set(dom.bubble, { xPercent: -50, yPercent: -100 });
  }

  /* A sentence ends at . ! or ? before a space or the end (as in pages.js). */
  function sentencesOf(text) {
    var parts = String(text).match(/[\s\S]*?[.!?]+(?=\s|$)\s*/g);
    return parts && parts.length > 1 && parts.join('') === String(text) ? parts : [String(text)];
  }
  function plain(text) { return String(text).replace(/ /g, ' '); }

  /* The bubble's height in px with its tallest sentence in it: each one laid
     out unseen, then put away. placeBubble keeps its foot that far below
     the window's top, so the bubble never grows past it. */
  function tallest(texts) {
    return unseen(function () {
      var h = 0;
      texts.forEach(function (t) {
        bubbleSay.reserve(t);
        h = Math.max(h, dom.bubble.offsetHeight);
      });
      bubbleSay.clear();
      return h;
    });
  }

  /* A line by key in the opening's bubble, a sentence at a time, its
     recording (when there is one) under it and its words on the recording's
     cues. Swifty waves for the first sentence and talks for the rest. */
  function sayInBubble(key) {
    var text = T(key);
    var I = global.I18n;
    var cues = I && I.cues && I.voiced && I.voiced().indexOf(key) >= 0 ? I.cues(key, plain(text)) : null;
    var w = 0;
    var split = sentencesOf(text).map(function (s) {
      var n = (s.match(/\S+\s*/g) || []).length;
      var at = cues ? cues.slice(w, w + n) : null;
      w += n;
      return { text: s.trim(), at: at && at.length ? at : null };
    });
    placeBubble(0);
    placeBubble(tallest(split.map(function (s) { return s.text; })));
    var t0 = performance.now();
    var heard = quiet(K.hear(key));
    var said = split.reduce(function (chain, s, i) {
      return chain.then(function () {
        var gap = Promise.resolve();
        if (i > 0) {
          gap = (s.at ? Flow.wait(t0 + s.at[0] - OUT_LEAD - performance.now()) : Flow.wait(BEAT))
            .then(function () { return anim(Beats.lineOut(dom.bubbleType)); })
            .then(function () { M.set(dom.bubbleType, { clearProps: 'opacity,transform,filter' }); });
        }
        return gap.then(function () {
          mascot.state(i === 0 ? 'waving' : 'talking');
          var late = performance.now() - t0;
          var over = { onWord: rowAhead };
          if (s.at) over.at = s.at.map(function (c) { return Math.max(0, c - late); });
          var reveal = unseen(function () {
            var r = bubbleSay.reserve(s.text, over);
            takeShape();
            return r;
          });
          /* its first row: the bubble pops in that size, or eases there
             from the sentence before */
          if (i === 0) {
            frameTo(shape.w, shape.h[0], 0);
            quiet(anim(bubbleIn()));
          } else {
            quiet(anim(frameTo(shape.w, shape.h[0], MORPH_S, 'power2.inOut')));
          }
          return reveal().then(function () {
            /* the wave is put down between the sentences, not cut off */
            if (i === 0 && split.length > 1) mascot.settle();
          });
        });
      });
    }, Promise.resolve());
    return Promise.all([said, heard]);
  }

  /* The tablet -- the board's header line -- is shut while it has no line,
     and pops in from its tail as one arrives. pages.js writes every line
     into the ghost first (laid out, unseen), so the ghost says whether there
     is a line. */
  function watchTablet() {
    var p = dom.prompt;
    var ghost = p && p.querySelector('.type-ghost');
    if (!ghost || !global.MutationObserver) return;
    var empty = !ghost.textContent;
    p.classList.toggle('is-empty', empty);
    new MutationObserver(function () {
      var now = !ghost.textContent;
      if (now === empty) return;
      empty = now;
      p.classList.toggle('is-empty', now);
      if (!now && !Flow.isFast() && !M.reducedMotion()) {
        var tl = M.timeline({
          willChange: p, willChangeValue: 'transform, opacity',
          revert: function () { M.set(p, { clearProps: 'transform' }); }
        });
        tl.fromTo(p, { opacity: 0, scale: 0.6 },
          { opacity: 1, scale: 1, duration: M.dur(0.4), ease: 'back.out(1.5)' });
      }
    }).observe(ghost, { childList: true, characterData: true, subtree: true });
  }

  /* The row he and his tablet stand in is centred along the board's top
     and is only as wide as the two of them, so a line of a new length moves
     it. It glides there rather than jumping: measured where it stood and
     where it now stands (layout, so a glide under way never counts), then
     eased from the old place to the new. Under Skip or reduced motion it
     simply stands in its new place. A resized board is not a new line:
     nothing glides then. */
  function watchSpeaker() {
    var row = dom.speaker;
    if (!row || !global.ResizeObserver) return;
    var last = null, wide = 0, mode = false;
    new ResizeObserver(function () {
      var now = row.offsetLeft, w = dom.board.offsetWidth, fin = finaleOn();
      /* a move into or out of the end's layout is not a new line, and in it
         the column stays centred by itself: no glide */
      var shift = last === null || w !== wide || fin !== mode ? 0 : last - now;
      last = now;
      wide = w;
      mode = fin;
      if (Math.abs(shift) < 0.5) return;
      if (fin || !boardShown || Flow.isFast() || M.reducedMotion()) {
        M.set(row, { x: 0, overwrite: true });
        return;
      }
      var from = (Number(global.gsap.getProperty(row, 'x')) || 0) + shift;
      M.set(row, { x: from, overwrite: true });
      M.to(row, {
        x: 0, duration: M.dur(0.42), ease: 'power2.inOut',
        onStart: function () { row.style.willChange = 'transform'; },
        onComplete: function () { row.style.willChange = ''; }
      });
    }).observe(row);
  }

  /* ======================================================================
   * Swifty's moods, from the lines he says
   * ====================================================================== */
  var lineN = 0, celebrateUntil = 0;
  function moodOf(verdict) {
    if (verdict === 'yes') return performance.now() < celebrateUntil ? 'celebrating' : 'happy';
    if (verdict === 'no') return 'confused';
    return 'talking';
  }
  function wrapKit() {
    var say0 = K.say, voice0 = K.voiceOver, cheer0 = K.celebrate;
    function after(p, mine) {
      function done() { if (mine === lineN && onBoard()) mascot.settle(); }
      if (p && p.then) p.then(done, done);
      return p;
    }
    K.say = function (key, verdict) {
      var mine = ++lineN;
      if (onBoard()) mascot.state(moodOf(verdict));
      return after(say0.apply(K, arguments), mine);
    };
    if (voice0) {
      K.voiceOver = function () {
        var mine = ++lineN;
        if (onBoard()) mascot.state('talking');
        return after(voice0.apply(K, arguments), mine);
      };
    }
    if (cheer0) {
      K.celebrate = function () {
        var r = cheer0.apply(K, arguments);
        if (onBoard()) {
          var mine = ++lineN;
          celebrateUntil = performance.now() + CELEBRATE_MS;
          mascot.state('celebrating');
          quiet(Flow.wait(CELEBRATE_MS).then(function () { if (mine === lineN && onBoard()) mascot.settle(); }));
        }
        return r;
      };
    }
  }

  /* ======================================================================
   * The opening, at rest and away
   * ====================================================================== */
  /* Before its first beat: the board away, the film blank, Swifty unseen on
     the film's Swifty's spot, the bubble shut. */
  function introRest() {
    dom.intro.hidden = false;
    dom.board.classList.add('is-away');
    M.set(dom.board, { opacity: 0, scale: 0.94 });
    M.set(dom.lesson, { opacity: 1 });
    boardShown = false;
    film.shown = '';
    filmDraw(-1);
    bubbleShut();
    slotOnFilm();
    M.set(dom.slot, { clearProps: 'transform' });
    mascot.placeIn(dom.slot);
    M.set(mascot.el, { opacity: 0, clearProps: 'transform' });
    mascot.idle();
    swiftyOn = false;
  }
  /* The opening put away: its layer hidden, nothing of it left running. */
  function introAway() {
    film.shown = '';
    filmDraw(-1);
    bubbleShut();
    dom.intro.hidden = true;
  }
  /* The board up and Swifty in his corner, at once: any scene but the
     opening opens on this. */
  function boardUpNow() {
    introAway();
    dom.board.classList.remove('is-away');
    M.set(dom.board, { opacity: 1, clearProps: 'transform' });
    M.set(dom.lesson, { opacity: 1 });
    boardShown = true;
    mascot.placeIn(dom.perch);
    M.set(mascot.el, { opacity: 1, clearProps: 'transform' });
    if (!mascot.current()) mascot.idle();
  }

  /* ======================================================================
   * The opening, beat by beat
   * ====================================================================== */
  /* The film runs at once: the reindeer comes in from past the window's
     edge, Swifty lands in the middle, and the sled is away. */
  function filmIn() {
    sfx('whoosh', dom.film);
    return playFilm();
  }

  /* He grows a little where he stands, about his feet (eased out, with a
     touch of bounce: he is arriving). His cell, not the bird, is scaled:
     placeBubble reads the cell's box, so the bubble stands over him at
     his new size. */
  function grow() {
    var e = dom.slot;
    var tl = M.timeline({ willChange: e, willChangeValue: 'transform' });
    tl.set(e, { transformOrigin: (MID * 100) + '% ' + (FEET * 100) + '%' });
    tl.to(e, { scale: HELLO_GROW, duration: M.dur(0.5), ease: 'back.out(1.4)' });
    return anim(tl);
  }

  function hello() { return sayInBubble('h1Hey'); }

  function helloAway() {
    mascot.settle();
    return anim(bubbleOut());
  }

  /* He is gone: a little gather, then he shrinks away into the air (eased
     in: he is leaving). */
  function vanish() {
    var e = mascot.el;
    sfx('sparkle', e);
    var tl = M.timeline({ willChange: e, willChangeValue: 'transform, opacity' });
    tl.set(e, { transformOrigin: (MID * 100) + '% 55%' });
    tl.to(e, { scaleX: 1.08, scaleY: 0.92, duration: M.dur(0.12), ease: 'power2.out' });
    tl.to(e, { scaleX: 0.15, scaleY: 0.15, opacity: 0, duration: M.dur(0.3), ease: 'power2.in' });
    return anim(tl);
  }

  /* Then the panel comes in, and Swifty pops up in its top-left corner,
     where he stays. */
  function boardIn() {
    var e = mascot.el;
    sfx('whoosh', dom.board, 0.85);
    boardShown = true;
    mascot.placeIn(dom.perch);
    M.set(e, { opacity: 0, scaleX: 0.3, scaleY: 0.3, transformOrigin: (MID * 100) + '% ' + (FEET * 100) + '%' });
    M.set(dom.board, { opacity: 0 });
    dom.board.classList.remove('is-away');
    var tl = M.timeline({
      willChange: [dom.board, e], willChangeValue: 'transform, opacity',
      revert: function () {
        M.set(dom.board, { opacity: 1, clearProps: 'transform' });
        M.set(e, { opacity: 1, clearProps: 'transform' });
      }
    });
    tl.fromTo(dom.board, { opacity: 0, scale: 0.94 },
      { opacity: 1, scale: 1, duration: M.dur(0.7), ease: 'power3.out' });
    tl.to(e, { opacity: 1, scaleX: 1, scaleY: 1, duration: M.dur(0.42), ease: 'back.out(1.6)' }, M.dur(0.38));
    tl.call(function () { if (Beats.pop) Beats.pop(); }, null, '<');
    return anim(tl).then(introAway);
  }

  function playHello() {
    return K.seq([
      K.wipeBoard,
      function () { introRest(); return Flow.wait(M.reducedMotion() ? 0 : WELCOME_FADE); },
      function () {
        /* the film and the idle decoded before the film runs -- never
           longer than LOAD_CAP: a missing picture must not stop the lesson */
        return anim(Promise.race([ready, new Promise(function (r) { setTimeout(r, LOAD_CAP); })]));
      },
      filmIn,
      grow,
      function () { return Flow.wait(SHORT); },
      hello,
      function () { return Flow.wait(LOOK); },
      helloAway,
      vanish,
      function () { return Flow.wait(SHORT); },
      boardIn
    ]);
  }

  /* ======================================================================
   * The end: Swifty in the middle of the panel
   * ======================================================================
     css/swifty.css .is-finale turns his row into a column in the panel's
     middle: the tablet on top, its tail turned down at his hat, then
     Swifty, big. He gets there whole -- measured where he stood and where
     he now stands, then moved and grown back from the one to the other by a
     single transform -- never faded and never in two places. finale()
     resolves with the point just under his feet, in board widths (cqw from
     the board's top-left), for Play again to stand on. */
  var FINALE_S = 0.9;           /* s: the glide from the corner to the middle */
  function finaleOn() { return !!(dom && dom.lesson.classList.contains('is-finale')); }
  function footOf() {
    var L = dom.lesson.getBoundingClientRect(), r = dom.perch.getBoundingClientRect();
    var unit = L.width / 100 || 1;
    return { x: (r.left + MID * r.width - L.left) / unit, y: (r.top + FEET * r.height - L.top) / unit };
  }
  function finale() {
    if (!dom || !mascot) return Promise.resolve(null);
    if (!onBoard()) boardUpNow();
    var e = mascot.el;
    M.set(e, { clearProps: 'transform' });
    var from = e.getBoundingClientRect();
    dom.lesson.classList.add('is-finale');
    M.set(dom.speaker, { x: 0, overwrite: true });
    var to = e.getBoundingClientRect();
    if (!to.width || (Math.abs(from.left - to.left) < 1 && Math.abs(from.top - to.top) < 1)) {
      return Promise.resolve(footOf());
    }
    sfx('whoosh', e, 0.7);
    var tl = M.timeline({
      willChange: e, willChangeValue: 'transform',
      revert: function () { M.set(e, { clearProps: 'transform' }); }
    });
    tl.fromTo(e,
      { x: from.left - to.left, y: from.top - to.top, scale: from.width / to.width, transformOrigin: '0% 0%' },
      { x: 0, y: 0, scale: 1, duration: M.dur(FINALE_S), ease: 'power2.inOut' });
    return anim(tl).then(function () {
      M.set(e, { clearProps: 'transform' });
      return footOf();
    });
  }
  /* Back to his corner, at once (any scene but the end). */
  function finaleOff() {
    if (!finaleOn()) return;
    dom.lesson.classList.remove('is-finale');
    if (mascot) M.set(mascot.el, { clearProps: 'transform' });
    M.set(dom.speaker, { x: 0, overwrite: true });
  }

  /* ======================================================================
   * Registration
   * ====================================================================== */
  function build() {
    if (dom) return;
    dom = {
      intro: $('intro'), shot: $('introShot'), film: $('introFilm'),
      slot: $('introSlot'), bubble: $('introBubble'), bubbleType: $('introType'),
      board: $('board'), lesson: $('lesson'), perch: $('perch'), prompt: $('prompt'),
      speaker: $('speaker')
    };
    if (!dom.intro || !dom.slot || !dom.perch || !dom.prompt) {
      console.error('swifty.js: #intro, #introSlot, #perch or #prompt is missing from index.html.');
      return;
    }
    /* the landed Swifty's middle, across the film's frame: css/swifty.css
       puts it on the window's middle */
    if (FILM && dom.shot) dom.shot.parentNode.style.setProperty('--film-mid', String(FILM.mid / FILM.w));
    /* built as Play is pressed, before anything fades the board up: the
       opening holds it away until its own turn (boardIn) */
    dom.board.classList.add('is-away');
    addTail(dom.bubble, 'down');
    addTail(dom.prompt);
    addTail(dom.prompt, 'down');           /* shown only on the end's layout */
    bubbleSay = Typer.create(dom.bubbleType, { fit: true });
    mascot = Mascot.create({ slot: dom.slot, idle: false });
    watchTablet();
    watchSpeaker();
  }

  wrapKit();

  Pages.addSection({
    name: 'hello',
    scenes: [{ name: 'hello', play: playHello }],
    build: build,
    parts: function () { return []; },
    reset: function () {}            /* the opening keeps its pieces off the figure */
  });

  Pages.onLevel(function (where) {
    if (dom && where && where.name !== 'the end') finaleOff();
    if (!dom || !mascot || !where || where.name === 'hello') return;
    if (boardShown && onBoard() && dom.intro.hidden) return;
    boardUpNow();
  });

  global.Swifty = {
    mascot: function () { return mascot; },
    boardUp: boardUpNow,
    finale: finale,
    /* the point under his feet now, on the end's layout (null off it): his
       closing line, said after finale(), can take two rows and move him */
    foot: function () { return finaleOn() ? footOf() : null; }
  };
})(window);
