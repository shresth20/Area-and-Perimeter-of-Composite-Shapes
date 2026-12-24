/* ==========================================================================
 * animations.js -- the beats this lesson is built out of, and its sound
 * --------------------------------------------------------------------------
 * Everything here returns a GSAP animation made through motion.js, so every
 * one is tracked: Skip lands them all on their last frame, and a Replay kills
 * them and hands back whatever they had written inline. Nothing in this file
 * decides WHEN it happens -- that is pages.js and the sections.
 *
 * Transform and opacity only, plus the stroke reveal (a dash offset on an
 * SVG path, which costs no layout).
 *
 * Load order: js/motion.js -> js/flow.js -> js/geo.js -> js/animations.js
 * ========================================================================== */
(function (global) {
  'use strict';

  var M = global.Motion;
  var G = global.Geo;
  var NS = 'http://www.w3.org/2000/svg';

  /* ======================================================================
   * Sound
   * Every beat asks js/sound.js for the sound of what it does -- a card
   * laid down, a line pencilled, a point dropped in -- placed on its own
   * timeline, so the sound lands on the frame it belongs to. sound.js picks
   * the clip and decides whether it may sound: never while Skip runs a page
   * out, never twice at once.
   * ====================================================================== */
  var S = global.Sound;
  function cue(name, el, o) {
    if (!S) return;
    var opts = {};
    if (o) Object.keys(o).forEach(function (k) { opts[k] = o[k]; });
    if (el) opts.el = el;
    S.cue(name, opts);
  }
  /* a cue `at` seconds into a timeline, on the same clock as its tweens */
  function cueAt(tl, at, name, el, o) {
    tl.call(cue, [name, el, o], M.gap(at));
  }
  /* The pencil on the paper while a stroke runs (at .. at + seconds): held
     for a long stroke, one flick for a short one, nothing for a tick of a
     line (a tap's own sound covers that). */
  var PENCIL_MIN = 0.45;
  var PENCIL_HOLD = 0.7;    /* a side drawn slowly (0.8 s and up) is heard all the way along */
  function pencil(tl, at, seconds, el) {
    if (!S || !(seconds >= PENCIL_MIN)) return;
    var secs = M.dur(seconds);
    if (secs < PENCIL_HOLD) { cueAt(tl, at, 'swipe', el); return; }
    var pen = null;
    tl.call(function () {
      if (pen) pen.stop(0.05);
      pen = S.held('pencil', secs + 0.4, { el: el });
    }, null, M.gap(at));
    tl.call(function () {
      if (pen) { pen.stop(0.16); pen = null; }
    }, null, M.gap(at) + secs);
  }

  /* The sounds the pages and sections ask for by name. A 'click' is a
     control pressed: sound.js knows which one, and how it should sound. */
  function sfx(key) {
    if (!S) return;
    if (key === 'click') return S.press();
    if (key === 'cheer') return S.cheer();
    if (key === 'start') return S.start();
    return S.cue(key);
  }
  function ringing() { return S ? S.ringing() : 0; }
  /* something small landing (a section's own little arrivals) */
  function pop() { if (S) S.cue('pop'); }

  /* ======================================================================
   * Strokes -- the dash trick
   * ====================================================================== */
  function pathLength(p) {
    try { return p.getTotalLength ? p.getTotalLength() : 0; } catch (e) { return 0; }
  }
  function stroke(tl, path, at, seconds, ease) {
    var len = pathLength(path) || 1;
    path.style.strokeDasharray = len + ' ' + len;
    path.style.strokeDashoffset = len;
    tl.to(path, { strokeDashoffset: 0, duration: M.dur(seconds), ease: ease || 'power2.out' }, M.gap(at));
  }
  function undash(paths) {
    paths.forEach(function (p) {
      if (!p || !p.style) return;
      p.style.strokeDasharray = '';
      p.style.strokeDashoffset = '';
    });
  }
  /* A solid line drawn from its start to its end. */
  function growLine(line, seconds, ease) {
    M.set(line, { opacity: 1 });
    seconds = M.fit(seconds || 0.55);
    var tl = M.timeline({ revert: function () { undash([line]); } });
    stroke(tl, line, 0, seconds, ease || 'power2.out');
    pencil(tl, 0, seconds, line);
    return tl;
  }

  /* ---- a dashed line, drawn ---------------------------------------------------
     A dashed line cannot be drawn with the dash trick -- the trick IS a dash
     pattern -- so it is drawn through a mask: a solid, wider path over the
     same line is stroked out from its start, and the dashes show wherever it
     has reached. The mask lives in the picture's own defs, in the line's
     user space, so it follows the line if its group is moved. */
  var masks = 0;
  function maskFor(line) {
    if (line.__mask) return line.__mask;
    var svg = line.ownerSVGElement;
    var defs = svg.querySelector('#maskDefs');
    if (!defs) {
      defs = svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
      defs.setAttribute('id', 'maskDefs');
    }
    var id = 'lineMask' + (++masks);
    var mask = document.createElementNS(NS, 'mask');
    mask.setAttribute('id', id);
    mask.setAttribute('maskUnits', 'userSpaceOnUse');
    mask.setAttribute('x', -2000); mask.setAttribute('y', -2000);
    mask.setAttribute('width', 5000); mask.setAttribute('height', 5000);
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('class', 'tg__mask');
    path.setAttribute('d', line.getAttribute('d'));
    mask.appendChild(path);
    defs.appendChild(mask);
    line.setAttribute('mask', 'url(#' + id + ')');
    line.__mask = path;
    return path;
  }
  /* silent: no pencil tapping along it (it appears at once under reduced
     motion, and what lands after it is the one sound) */
  function drawDashed(line, seconds, ease, silent) {
    M.set(line, { opacity: 1 });
    var reveal = maskFor(line);
    var tl = M.timeline({ revert: function () { undash([reveal]); } });
    stroke(tl, reveal, 0, M.fit(seconds || 0.7), ease || 'power1.inOut');
    if (!silent) cueAt(tl, 0, 'dots', line);
    return tl;
  }

  /* ---- a shape made by a pen ---------------------------------------------------
     A dot lands on the first corner and runs once round the outline, the
     stroke drawn behind it; then the colour is poured in. */
  function drawPoly(s, opts) {
    var o = opts || {};
    var seconds = M.fit(o.time || 1.2, 0.25);
    var tip = G.el('circle', { 'class': 'tg__pen', r: 7 }, s.g);
    var len = pathLength(s.edge) || 1;
    var start = s.pts[0];
    tip.setAttribute('cx', start.x);
    tip.setAttribute('cy', start.y);
    M.set(tip, { opacity: 1, scale: 0, transformOrigin: 'center center' });
    M.set(s.edge, { opacity: 1 });
    var run = { t: 0 };
    var tl = M.timeline({
      revert: function () {
        undash([s.edge]);
        if (tip.parentNode) tip.parentNode.removeChild(tip);
      }
    });
    tl.to(tip, { scale: 1, duration: M.dur(0.2), ease: M.POP }, 0);
    stroke(tl, s.edge, 0.2, seconds, 'sine.inOut');
    /* the pen touches down and draws -- unless the shape simply appears
       (reduced motion), when the colour going in is the one sound */
    if (!M.reducedMotion() || o.fill === false) {
      cueAt(tl, 0, 'tick', s.g);
      pencil(tl, 0.2, seconds, s.g);
    }
    tl.to(run, { t: 1, duration: M.dur(seconds), ease: 'sine.inOut', onUpdate: function () {
      var p = s.edge.getPointAtLength(run.t * len);
      tip.setAttribute('cx', G.round2(p.x));
      tip.setAttribute('cy', G.round2(p.y));
    } }, M.gap(0.2));
    tl.to(tip, { scale: 0, opacity: 0, duration: M.dur(0.2), ease: 'power2.in' }, M.gap(0.2 + seconds));
    if (o.fill !== false) {
      var c = s.centre();
      tl.fromTo(s.fill, { opacity: 0, scale: 0.9, svgOrigin: c.x + ' ' + c.y },
        { opacity: 1, scale: 1, duration: M.dur(0.5), ease: 'power2.out' }, M.gap(0.2 + seconds));
      cueAt(tl, 0.2 + seconds, 'wash', s.g);         /* the colour poured in */
    }
    return tl;
  }
  /* The whole shape fading in, for one that is not being drawn. */
  /* The whole shape faded in where it stands (no scale), for halves that
     must keep meeting along their shared edge. */
  function fadePoly(s, seconds) {
    M.set([s.edge, s.fill], { opacity: 1 });
    M.set(s.g, { opacity: 0 });
    var tl = M.timeline({ willChange: s.g, willChangeValue: 'opacity' });
    tl.to(s.g, { opacity: 1, duration: M.dur(seconds || 0.5), ease: 'power2.out' });
    cueAt(tl, 0, 'wash', s.g);
    return tl;
  }
  function showPoly(s, seconds) {
    var c = s.centre();
    var tl = M.timeline({ willChange: s.g, willChangeValue: 'opacity' });
    M.set([s.edge, s.fill], { opacity: 1 });
    tl.fromTo(s.g, { opacity: 0, scale: 0.94, svgOrigin: c.x + ' ' + c.y },
      { opacity: 1, scale: 1, duration: M.dur(seconds || 0.5), ease: 'power3.out' });
    cueAt(tl, 0, 'wash', s.g);
    return tl;
  }
  function putPoly(s) { M.set([s.edge, s.fill, s.g], { opacity: 1 }); }

  /* ---- the little marks ------------------------------------------------------- */
  /* The right-angle square popping into its corner. */
  function squareIn(sq) {
    var at = sq.at;
    M.set(sq, { opacity: 1 });
    var tl = M.timeline({ revert: function () { M.set(sq, { clearProps: 'transform' }); } });
    tl.fromTo(sq, { scale: 0, svgOrigin: at.x + ' ' + at.y },
      { scale: 1, svgOrigin: at.x + ' ' + at.y, duration: M.dur(0.36), ease: 'back.out(2.2)' });
    cueAt(tl, 0, 'tick', sq);
    return tl;
  }
  /* Angle arcs drawn round their corners, one after another. */
  function arcsIn(list, each) {
    var tl = M.timeline();
    [].concat(list).filter(Boolean).forEach(function (a, i) {
      var at = i * (each == null ? 0.16 : each);
      tl.add(growLine(a, 0.38, 'power2.out'), M.gap(at));
      cueAt(tl, at, 'swipe', a, { volume: 0.7 });
    });
    return tl;
  }
  /* A corner's mark (square or arc) swelling once and settling: "look here". */
  function markPulse(marks, times) {
    var list = [].concat(marks).filter(Boolean);
    var tl = M.timeline({ revert: function () { M.set(list, { clearProps: 'transform' }); } });
    var n = times || 1;
    if (list.length) cueAt(tl, 0, 'drop', list[0]);        /* look here */
    list.forEach(function (m) {
      var at = m.at || { x: 0, y: 0 };
      for (var i = 0; i < n; i++) {
        var t0 = i * 0.62;
        tl.to(m, { scale: 1.45, svgOrigin: at.x + ' ' + at.y, duration: M.dur(0.24), ease: 'power2.out' }, M.gap(t0))
          .to(m, { scale: 1, svgOrigin: at.x + ' ' + at.y, duration: M.dur(0.36), ease: M.POP }, M.gap(t0 + 0.24));
      }
    });
    return tl;
  }
  /* A short arrow drawn from the word to the mark: shaft first, the head
     put on its tip while the shaft still has a few frames to run. */
  function arrowIn(a, pace) {
    var k = pace || 1;
    M.set([a.line, a.head, a.g], { opacity: 1 });
    var tl = M.timeline({ revert: function () { undash([a.line, a.head]); } });
    stroke(tl, a.line, 0, 0.34 * k, 'power2.inOut');
    stroke(tl, a.head, 0.26 * k, 0.14 * k, 'power2.out');
    cueAt(tl, 0, 'swipe', a.line, { volume: 0.8 });
    return tl;
  }
  /* A word sliding in beside the mark it names (from dx, dy), then its arrow. */
  function tagLabel(text, arrow, from) {
    var f = from || { x: 24, y: 0 };
    var tl = M.timeline({ willChange: text, willChangeValue: 'transform, opacity',
      revert: function () { M.set(text, { clearProps: 'transform' }); } });
    tl.fromTo(text, { opacity: 0, x: f.x, y: f.y }, { opacity: 1, x: 0, y: 0, duration: M.dur(0.42), ease: 'power3.out' }, 0);
    cueAt(tl, 0, 'deal', text);
    if (arrow) tl.add(arrowIn(arrow), M.gap(0.22));
    return tl;
  }
  /* A dimension line: ticks, the line out from its middle, heads, words. */
  function measureIn(m) {
    M.set(m.g, { opacity: 1 });
    M.set([m.ticks, m.line, m.heads], { opacity: 1 });
    var tl = M.timeline({ revert: function () { undash([m.line, m.ticks]); } });
    stroke(tl, m.ticks, 0, 0.22, 'power2.out');
    stroke(tl, m.line, 0.12, 0.42, 'power2.inOut');
    /* the line ruled out (with its words at once, under reduced motion,
       the writing is the one sound) */
    if (!m.label || !M.reducedMotion()) cueAt(tl, 0.12, 'swipe', m.g);
    tl.fromTo(m.heads, { opacity: 0 }, { opacity: 1, duration: M.dur(0.2), ease: 'power2.out' }, M.gap(0.46));
    if (m.label) {
      tl.fromTo(m.label, { opacity: 0, scale: 0.6, transformOrigin: 'center center' },
        { opacity: 1, scale: 1, duration: M.dur(0.34), ease: 'back.out(1.7)' }, M.gap(0.5));
      cueAt(tl, 0.5, 'write', m.label);              /* its length written in */
    }
    return tl;
  }

  /* ---- marks arriving and leaving ----------------------------------------- */
  function labelsIn(els, each) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'transform, opacity' });
    list.forEach(function (t, i) {
      var at = i * (each == null ? 0.16 : each);
      M.set(t, { opacity: 0, scale: 0.6, transformOrigin: 'center center' });
      tl.to(t, { opacity: 1, scale: 1, duration: M.dur(0.34), ease: 'back.out(1.7)' }, M.gap(at));
      cueAt(tl, at, 'write', t);
    });
    return tl;
  }
  /* A length's number popping in beside its side, once the side has been
     drawn: it swells up from small, a touch past its size, and settles,
     with the pop heard the moment it appears. Several, `each` s apart. */
  var POP_FROM = 0.3;       /* its size as it appears */
  var POP_SHOW = 0.16;      /* s: seen */
  var POP_GROW = 0.5;       /* s: grown to its size and settled */
  function popIn(els, each) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'transform, opacity',
                          revert: function () { M.set(list, { clearProps: 'transform' }); } });
    list.forEach(function (t, i) {
      var at = i * (each == null ? 0.16 : each);
      M.set(t, { opacity: 0, scale: POP_FROM, transformOrigin: 'center center' });
      tl.to(t, { opacity: 1, duration: M.dur(POP_SHOW), ease: 'power1.out' }, M.gap(at));
      tl.to(t, { scale: 1, duration: M.dur(POP_GROW), ease: 'back.out(1.8)' }, M.gap(at));
      cueAt(tl, at, 'pop-in', t);
    });
    return tl;
  }
  function fadeIn(els, seconds, stagger) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'opacity' });
    tl.to(list, { opacity: 1, duration: M.dur(seconds || 0.4), ease: 'power2.out', stagger: M.gap(stagger || 0) });
    return tl;
  }
  function fadeTo(els, alpha, seconds) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'opacity' });
    tl.to(list, { opacity: alpha, duration: M.dur(seconds || 0.4), ease: 'power2.inOut' });
    return tl;
  }

  /* ---- a part lit ----------------------------------------------------------- */
  /* A line breathing under a bloom of its own ink, n times (css). */
  var PULSE_SECS = 1.05;
  function partPulse(marks, times, secs) {
    var list = [].concat(marks).filter(Boolean);
    var n = times || 2;
    while (n > 1 && M.fit(PULSE_SECS * n) < PULSE_SECS * n) n--;     /* as many as the words leave time for */
    function off() {
      list.forEach(function (m) { m.classList.remove('is-pulsing'); m.style.removeProperty('--pulse-times'); });
    }
    var tl = M.timeline({ revert: off });
    if (list.length) cueAt(tl, 0, 'glow', list[0]);        /* a finger round a glass's rim */
    tl.call(function () {
      list.forEach(function (m) {
        m.classList.remove('is-pulsing');
        void m.getBoundingClientRect().width;
        m.style.setProperty('--pulse-times', String(n));
        m.classList.add('is-pulsing');
      });
    }, null, 0);
    tl.call(off, null, M.gap((secs || PULSE_SECS) * n));
    return tl;
  }
  /* A class held on marks for a while, then taken off (a glow, a tint). */
  function holdClass(els, cls, seconds) {
    var list = [].concat(els).filter(Boolean);
    function off() { list.forEach(function (m) { m.classList.remove(cls); }); }
    var tl = M.timeline({ revert: off });
    tl.call(function () { list.forEach(function (m) { m.classList.add(cls); }); }, null, 0);
    tl.call(off, null, M.gap(seconds || 1.5));
    return tl;
  }
  /* A shape flashing green: a right answer, two halves found to match. */
  function flashGreen(shapes, seconds) {
    var list = [].concat(shapes).map(function (s) { return s.g || s; });
    cue('correct', list[0]);
    return holdClass(list, 'is-flash', seconds || 1.5);
  }

  /* ---- points ----------------------------------------------------------------- */
  function dotIn(d) {
    M.set(d.g, { opacity: 1 });
    var tl = M.timeline({ revert: function () { M.set(d.core, { clearProps: 'transform' }); } });
    tl.fromTo(d.core, { scale: 0, transformOrigin: 'center center' },
      { scale: 1, duration: M.dur(0.34), ease: M.POP });
    cueAt(tl, 0, 'drop', d.g);                       /* a drop into still water */
    return tl;
  }
  function dotCall(d) { d.g.classList.add('is-calling'); }
  function dotStill(d) { d.g.classList.remove('is-calling'); }
  function dotOut(d) {
    d.g.classList.remove('is-calling');
    var tl = M.timeline({ willChange: d.g, willChangeValue: 'opacity' });
    tl.to(d.g, { opacity: 0, duration: M.dur(0.3), ease: 'power2.in' });
    return tl;
  }

  /* ---- the figure moved -------------------------------------------------- */
  /* Heard as what the move is: slid across the paper; carried off (an
     ease-in move is a departure) up into the air; or picked up (a swell
     where it stands). */
  function moveSound(v, seconds) {
    if (!(seconds >= 0.25)) return null;
    if (v.x != null || v.y != null) return /\.in$/.test(String(v.ease)) ? 'lift' : 'slide';
    return v.scale > 1 ? 'grab' : null;
  }
  function moveGroup(g, vars, seconds, ease, origin) {
    var tl = M.timeline({ willChange: g, willChangeValue: 'transform' });
    var v = Object.assign({ duration: M.dur(seconds || 0.7), ease: ease || 'power2.inOut' }, vars);
    if (origin) v.svgOrigin = origin;
    tl.to(g, v);
    var heard = moveSound(v, seconds || 0.7);
    if (heard) cueAt(tl, 0, heard, g);
    return tl;
  }
  function slideGroup(g, x, y, seconds) {
    return moveGroup(g, { x: x, y: y || 0 }, seconds || 0.75);
  }

  /* ---- right and wrong on the figure ------------------------------------------ */
  var SHAKE = [-5, 5, -5, 5, -4, 4, 0];
  function shake(tl, el, seconds) {
    var each = M.dur(seconds || 0.3) / SHAKE.length;
    SHAKE.forEach(function (x, i) {
      tl.to(el, { x: x, duration: each, ease: i === SHAKE.length - 1 ? 'power2.out' : 'none' });
    });
  }
  function markWrong(el, hold) {
    el.classList.remove('is-near');
    el.classList.add('is-wrong');
    cue('wrong', el);
    var tl = M.timeline({
      willChange: el, willChangeValue: 'transform',
      revert: function () { M.set(el, { clearProps: 'transform' }); }
    });
    shake(tl, el);
    tl.to({}, { duration: M.dur(hold == null ? 0.6 : hold) });
    return tl;
  }

  /* ---- dock boxes and the names dropped in them ----------------------------- */
  function boxIn(box) {
    M.set([box.g, box.rect], { opacity: 1 });
    var c = box.centre;
    var tl = M.timeline({ revert: function () { M.set(box.g, { clearProps: 'transform' }); } });
    tl.fromTo(box.g, { opacity: 0, scale: 0.85, svgOrigin: c.x + ' ' + c.y },
      { opacity: 1, scale: 1, svgOrigin: c.x + ' ' + c.y, duration: M.dur(0.4), ease: 'back.out(1.6)' });
    cueAt(tl, 0, 'card', box.g);
    return tl;
  }
  /* A name dropped in the right box flies the rest of the way in and
     shrinks out as the word is set inside -- the chip becoming the label. */
  function chipDock(chip, dx, dy) {
    var x = global.gsap.getProperty(chip, 'x') || 0;
    var y = global.gsap.getProperty(chip, 'y') || 0;
    cue('snap', chip);                               /* dropped into its place */
    return M.to(chip, {
      x: x + dx, y: y + dy, scale: 0.55, opacity: 0,
      duration: M.dur(0.4), ease: 'power2.inOut', overwrite: 'auto',
      onComplete: function () {
        chip.classList.add('is-docked');
        M.set(chip, { clearProps: 'transform,opacity' });
      }
    });
  }
  function chipHome(chip) {
    var far = Math.abs(global.gsap.getProperty(chip, 'x') || 0) + Math.abs(global.gsap.getProperty(chip, 'y') || 0);
    if (far > 12) cue('slide', chip, { volume: 0.75 });   /* slid back to the tray */
    return M.to(chip, { x: 0, y: 0, scale: 1, duration: M.dur(0.36), ease: 'power3.out', overwrite: 'auto' });
  }
  function boxRight(box) {
    box.rect.classList.remove('is-wrong', 'is-near');
    box.rect.classList.add('is-right');
    cue('correct', box.g);
    M.set(box.text, { opacity: 0, scale: 0.7, transformOrigin: 'center center' });
    M.set(box.badge, { opacity: 1, scale: 0, transformOrigin: 'center center' });
    var tl = M.timeline({ willChange: [box.text, box.badge], willChangeValue: 'transform, opacity' });
    tl.to(box.rect, { scale: 1.05, transformOrigin: 'center center', duration: M.dur(0.14), ease: 'power2.out' }, 0)
      .to(box.rect, { scale: 1, duration: M.dur(0.3), ease: M.POP }, M.gap(0.14))
      .to(box.text, { opacity: 1, scale: 1, duration: M.dur(0.36), ease: 'back.out(1.7)' }, M.gap(0.06))
      .to(box.badge, { scale: 1, duration: M.dur(0.34), ease: M.POP }, M.gap(0.16));
    return tl;
  }
  function boxPut(box) {
    box.rect.classList.remove('is-wrong', 'is-near');
    box.rect.classList.add('is-right');
    M.set([box.g, box.rect, box.text, box.badge], { opacity: 1 });
  }

  /* ---- the names in the tray, and the answers ----------------------------- */
  function trayIn(tray, chips) {
    tray.removeAttribute('hidden');
    var tl = M.timeline({ willChange: chips, willChangeValue: 'transform, opacity' });
    tl.fromTo(chips, { opacity: 0, y: 26, scale: 0.92 },
      { opacity: 1, y: 0, scale: 1, duration: M.dur(0.42), ease: M.POP, stagger: M.gap(0.12) });
    dealt(tl, chips, 0.12);
    return tl;
  }
  /* one card dealt for each, on its own beat of the stagger */
  function dealt(tl, list, each) {
    [].concat(list).filter(Boolean).forEach(function (el, i) { cueAt(tl, i * each, 'deal', el); });
  }
  /* The names sliding in from the right, one under the other. */
  function trayInSide(tray, chips) {
    tray.removeAttribute('hidden');
    var tl = M.timeline({ willChange: chips, willChangeValue: 'transform, opacity' });
    tl.fromTo(chips, { opacity: 0, x: 60 },
      { opacity: 1, x: 0, duration: M.dur(0.46), ease: 'power3.out', stagger: M.gap(0.14) });
    dealt(tl, chips, 0.14);
    return tl;
  }
  function trayOut(tray, chips) {
    var list = (chips || []).filter(function (c) { return !c.classList.contains('is-docked'); });
    var tl = M.timeline({
      willChange: list, willChangeValue: 'transform, opacity',
      revert: function () { tray.setAttribute('hidden', ''); }
    });
    if (list.length) {
      tl.to(list, { opacity: 0, y: 10, duration: M.dur(0.26), ease: 'power2.in', stagger: M.gap(0.03) });
      cueAt(tl, 0, 'card-out', tray);
    }
    else tl.to({}, { duration: M.dur(0.01) });
    return tl;
  }
  function choiceRight(btn) {
    btn.classList.remove('is-wrong');
    btn.classList.add('is-right');
    cue('correct', btn);
    return M.correct(btn);
  }
  function choiceWrong(btn) {
    btn.classList.add('is-wrong');
    cue('wrong', btn);
    return M.incorrect(btn);
  }
  /* The answers, one by one. */
  function optsIn(list) {
    M.set(list, { opacity: 0 });
    var tl = M.timeline({ willChange: list, willChangeValue: 'transform, opacity' });
    tl.fromTo(list, { opacity: 0, x: 40 },
      { opacity: 1, x: 0, duration: M.dur(0.42), ease: 'power3.out', stagger: M.gap(0.28) });
    dealt(tl, list, 0.28);
    return tl;
  }

  /* ---- cards and rows in the DOM layer ----------------------------------- */
  function cardIn(el, vars) {
    var tl = M.timeline({ willChange: el, willChangeValue: 'transform, opacity' });
    tl.fromTo(el, { opacity: 0, y: 14, scale: 0.96 },
      Object.assign({ opacity: 1, y: 0, scale: 1, duration: M.dur(0.42), ease: 'power3.out' }, vars || {}));
    cueAt(tl, 0, 'card', el);
    return tl;
  }
  function cardOut(els) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'transform, opacity' });
    if (list.length) {
      tl.to(list, { opacity: 0, y: -8, duration: M.dur(0.26), ease: 'power2.in', stagger: M.gap(0.03) });
      cueAt(tl, 0, 'card-out', list[0]);
    }
    else tl.to({}, { duration: M.dur(0.01) });
    return tl;
  }
  function rowIn(el) {
    var tl = M.timeline({ willChange: el, willChangeValue: 'transform, opacity' });
    tl.fromTo(el, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: M.dur(0.36), ease: 'power3.out' });
    cueAt(tl, 0, 'write', el);                       /* the line written in */
    return tl;
  }
  /* A formula set down as a plate: slides up, settles. */
  function ruleIn(el) {
    var tl = M.timeline({ willChange: el, willChangeValue: 'transform, opacity' });
    tl.fromTo(el, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: M.dur(0.55), ease: 'power3.out' });
    cueAt(tl, 0, 'card', el, { rate: 0.84 });        /* a heavier card: a plate */
    return tl;
  }
  function cardLit(el, seconds) {
    var tl = M.timeline({ revert: function () { el.classList.remove('is-lit'); } });
    cueAt(tl, 0, 'glow', el);
    tl.call(function () { el.classList.add('is-lit'); }, null, 0);
    tl.call(function () {}, null, M.gap(seconds || 1.6));
    return tl;
  }
  /* Words in a line breathing in their own colour (css .is-glowing). */
  function glowText(els, times) {
    var list = [].concat(els).filter(Boolean);
    var n = times || 2;
    function off() { list.forEach(function (m) { m.classList.remove('is-glowing'); m.style.removeProperty('--pulse-times'); }); }
    var tl = M.timeline({ revert: off });
    if (list.length) cueAt(tl, 0, 'sparkle', list[0]);
    tl.call(function () {
      list.forEach(function (m) {
        m.classList.remove('is-glowing');
        void m.getBoundingClientRect().width;
        m.style.setProperty('--pulse-times', String(n));
        m.classList.add('is-glowing');
      });
    }, null, 0);
    tl.call(off, null, M.gap(1.1 * n));
    return tl;
  }

  /* ======================================================================
   * Clearing up
   * ====================================================================== */
  /* Heard only when there is something to clear: the whole board (its
     figure groups, as every scene opens) turns over like a page; a part
     of it is wiped. */
  function inked(e) {
    if (String(e.tagName).toLowerCase() === 'g' && !e.firstElementChild) return false;
    return !(Number(global.gsap.getProperty(e, 'opacity')) < 0.02);
  }
  function clearFigure(parts) {
    var list = [].concat(parts).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'opacity' });
    if (list.length) {
      tl.to(list, { opacity: 0, duration: M.dur(0.36), ease: 'power2.in', stagger: M.gap(0.03) });
      var shown = list.filter(inked);
      if (shown.length) {
        var whole = shown.some(function (e) { return e.parentNode && e.parentNode === e.ownerSVGElement; });
        cueAt(tl, 0, whole ? 'page-turn' : 'wipe', shown[0]);
      }
    }
    else tl.to({}, { duration: M.dur(0.01) });
    return tl;
  }
  /* Marks taken off for good: faded, then hidden, so no later clearProps
     can bring them back. */
  function marksOut(els) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'opacity' });
    tl.to(list, { opacity: 0, duration: M.dur(0.3), ease: 'power2.in' });
    tl.call(function () { list.forEach(function (e) { e.setAttribute('visibility', 'hidden'); }); });
    return tl;
  }

  /* ======================================================================
   * The header: the section tag and the line
   * ====================================================================== */
  function tagIn(tag) {
    var tl = M.timeline({ willChange: tag, willChangeValue: 'transform, opacity',
      revert: function () { M.set(tag, { x: 0, y: 0, scale: 1 }); } });   /* keeps its centring */
    tl.fromTo(tag, { opacity: 0, scale: 0.6, y: -10 },
      { opacity: 1, scale: 1, y: 0, duration: M.dur(0.5), ease: 'back.out(1.8)' });
    cueAt(tl, 0, 'tag', tag);                        /* a new part of the lesson */
    return tl;
  }
  function tagOut(tag) {
    var tl = M.timeline({ willChange: tag, willChangeValue: 'transform, opacity' });
    tl.to(tag, { opacity: 0, scale: 0.8, duration: M.dur(0.22), ease: 'power2.in' });
    return tl;
  }
  /* The gold rules either side of the line, drawn out from the words. */
  function rulesIn(rules) {
    var tl = M.timeline({ willChange: rules, willChangeValue: 'transform, opacity' });
    tl.fromTo(rules[0], { opacity: 0, scaleX: 0, transformOrigin: '100% 50%' },
      { opacity: 1, scaleX: 1, duration: M.dur(0.42), ease: 'power3.out' }, 0);
    tl.fromTo(rules[1], { opacity: 0, scaleX: 0, transformOrigin: '0% 50%' },
      { opacity: 1, scaleX: 1, duration: M.dur(0.42), ease: 'power3.out' }, 0);
    return tl;
  }
  function lineOut(line) {
    var tl = M.timeline({ willChange: line, willChangeValue: 'transform, opacity' });
    tl.to(line, { opacity: 0, y: -8, duration: M.dur(0.26), ease: 'power2.in' });   /* crisp: no blur */
    return tl;
  }
  function controlIn(btn) {
    btn.removeAttribute('hidden');
    var tl = M.timeline({ willChange: btn, willChangeValue: 'transform, opacity' });
    tl.fromTo(btn, { opacity: 0, scale: 0.7, y: 10 }, { opacity: 1, scale: 1, y: 0, duration: M.dur(0.38), ease: 'back.out(1.6)' });
    cueAt(tl, 0.08, 'ready', btn);                   /* your turn */
    return tl;
  }
  function controlOut(btn) {
    var tl = M.timeline({
      willChange: btn, willChangeValue: 'transform, opacity',
      revert: function () { btn.setAttribute('hidden', ''); M.set(btn, { clearProps: 'transform,opacity' }); }
    });
    tl.to(btn, { opacity: 0, scale: 0.8, duration: M.dur(0.2), ease: 'power2.in', overwrite: 'auto' });
    return tl;
  }

  /* ======================================================================
   * Confetti
   * ====================================================================== */
  var BURST_N = 14;
  var HUES = ['sky', 'gold', 'pink', 'mint', 'white'];
  function confetti(host, x, y) {
    var bits = [];
    for (var i = 0; i < BURST_N; i++) {
      var round = i % 3 === 0;
      var size = 5 + Math.random() * 4;
      var e = document.createElementNS(NS, round ? 'circle' : 'rect');
      e.setAttribute('class', 'qz-bit qz-bit--' + HUES[i % HUES.length]);
      if (round) { e.setAttribute('cx', x); e.setAttribute('cy', y); e.setAttribute('r', size / 2); }
      else { e.setAttribute('x', x - size / 2); e.setAttribute('y', y - size * 0.3); e.setAttribute('width', size); e.setAttribute('height', size * 0.6); e.setAttribute('rx', 1); }
      host.appendChild(e);
      bits.push(e);
    }
    var tl = M.timeline({ revert: function () { bits.forEach(function (b) { if (b.parentNode) b.parentNode.removeChild(b); }); } });
    cue('burst', bits[0]);
    if (M.reducedMotion()) return tl;
    bits.forEach(function (b, i) {
      var ang = (i / BURST_N) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      var d = 58 + Math.random() * 52;
      var dx = Math.cos(ang) * d, dy = -Math.abs(Math.sin(ang)) * d * 0.9 - 14;
      M.set(b, { transformOrigin: 'center center' });
      tl.to(b, { x: dx, y: dy, rotation: (Math.random() - 0.5) * 540, duration: M.dur(0.55), ease: 'power2.out' }, 0)
        .to(b, { y: dy + 36 + Math.random() * 20, duration: M.dur(0.5), ease: 'power1.in' }, M.gap(0.5))
        .to(b, { opacity: 0, scale: 0.5, duration: M.dur(0.4), ease: 'power2.in' }, M.gap(0.62));
    });
    return tl;
  }
  var RAIN_N = 40;
  function confettiRain(host) {
    var layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    host.appendChild(layer);
    var remove = function () { if (layer.parentNode) layer.parentNode.removeChild(layer); };
    var w = layer.clientWidth, h = layer.clientHeight;
    if (M.reducedMotion() || !w || !h) { remove(); return M.timeline(); }
    var bits = [], plan = [];
    for (var i = 0; i < RAIN_N; i++) {
      var e = document.createElement('span');
      e.className = 'confetti__bit confetti__bit--' + HUES[i % HUES.length] + (i % 3 === 0 ? ' confetti__bit--round' : '');
      layer.appendChild(e);
      bits.push(e);
      plan.push({ x: (i + Math.random()) / RAIN_N * w, sway: (Math.random() - 0.5) * 70,
                  drop: h * (0.55 + Math.random() * 0.35), turn: (Math.random() - 0.5) * 720,
                  delay: Math.random() * 0.4, fall: 1.5 + Math.random() * 0.7 });
    }
    var tl = M.timeline({ willChange: bits, revert: remove });
    bits.forEach(function (b, n) {
      var p = plan[n];
      M.set(b, { x: p.x, y: -16, rotation: p.turn / 4, opacity: 1 });
      tl.to(b, { y: p.drop, duration: M.dur(p.fall), ease: 'power1.in' }, M.gap(p.delay))
        .to(b, { x: p.x + p.sway, rotation: p.turn, duration: M.dur(p.fall), ease: 'sine.inOut' }, M.gap(p.delay))
        .to(b, { opacity: 0, duration: M.dur(p.fall * 0.4), ease: 'power2.in' }, M.gap(p.delay + p.fall * 0.6));
    });
    return tl;
  }

  global.Beats = {
    sfx: sfx, pop: pop, ringing: ringing,
    /* every clip, for the loader to fetch before the lesson starts */
    sounds: function () { return S ? S.urls() : []; },
    stroke: stroke, undash: undash, pathLength: pathLength, growLine: growLine, drawDashed: drawDashed, pencil: pencil,
    drawPoly: drawPoly, showPoly: showPoly, fadePoly: fadePoly, putPoly: putPoly,
    squareIn: squareIn, arcsIn: arcsIn, markPulse: markPulse, arrowIn: arrowIn, tagLabel: tagLabel, measureIn: measureIn,
    labelsIn: labelsIn, popIn: popIn, fadeIn: fadeIn, fadeTo: fadeTo, marksOut: marksOut,
    partPulse: partPulse, holdClass: holdClass, flashGreen: flashGreen, glowText: glowText,
    dotIn: dotIn, dotCall: dotCall, dotStill: dotStill, dotOut: dotOut,
    moveGroup: moveGroup, slideGroup: slideGroup, shake: shake, markWrong: markWrong,
    boxIn: boxIn, chipDock: chipDock, chipHome: chipHome, boxRight: boxRight, boxPut: boxPut,
    trayIn: trayIn, trayInSide: trayInSide, trayOut: trayOut, choiceRight: choiceRight, choiceWrong: choiceWrong, optsIn: optsIn,
    cardIn: cardIn, cardOut: cardOut, rowIn: rowIn, ruleIn: ruleIn, cardLit: cardLit,
    clearFigure: clearFigure,
    tagIn: tagIn, tagOut: tagOut, rulesIn: rulesIn, lineOut: lineOut, controlIn: controlIn, controlOut: controlOut,
    confetti: confetti, confettiRain: confettiRain
  };
})(window);
