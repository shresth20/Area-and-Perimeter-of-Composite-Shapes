/* ==========================================================================
 * pages.js -- the board's kit, and the lesson's scene list
 * --------------------------------------------------------------------------
 * One scene is one `await` chain. Everything it waits on -- a stretch of
 * time, an animation, a tap -- is taken out through Flow, so the whole chain
 * unwinds in one go if the scene is replayed, and collapses to a few frames
 * if Skip is pressed. Nothing in here sets a timeout of its own.
 *
 * There is no mascot in this lesson. Every line is said by the voice and
 * shown on the board's header, a word at a time as it is heard, between two
 * gold rules; a right answer tints the line green and a wrong one amber.
 * The section's name stands on the board's top edge in a pill.
 *
 * The sections (js/s1-*.js ...) register through Pages.addSection and speak
 * through the kit handed to them (Pages.kit): the header line, the beats
 * timed to a phrase in it, the Next button that ends a page, the activities, the
 * board's housekeeping.
 *
 * The spotlight: as a line names a thing, that thing is lit, the rest of the
 * board fades back, and the words that name it are marked on the header
 * (K.cue, K.sayWith). The whole board comes back when the voice stops or
 * the learner's turn begins.
 *
 * Load order: motion.js -> flow.js -> mathtext.js -> typer.js -> geo.js
 *             -> animations.js -> widgets.js -> pages.js -> sections
 * ========================================================================== */
(function (global) {
  'use strict';

  var M = global.Motion;
  var Flow = global.Flow;
  var Beats = global.Beats;
  var W = global.W;

  function T(key, repl) { return global.T ? global.T(key, repl) : key; }

  /* ---- pacing ---------------------------------------------------------- */
  var BEAT  = 560;        /* between one line and the next                   */
  var SHORT = 280;        /* between two marks of one drawing                */
  var LOOK  = 1400;       /* a finished mark, left to be looked at           */
  var AUTO_TURN = 2000;   /* a self-turning page, held to be read            */
  var NUDGE_AFTER = 2600; /* ms with nothing done before the hand shows      */

  /* The figure's units: the stage is exactly this shape (css/style.css), so
     a point on the figure and a percentage of the layer over it agree. */
  var VB_W = 1000, VB_H = 440;

  var dom = null;
  var chips = [];
  var choiceBtns = [];
  var sayPrompt = null;
  var rulesOn = false;
  var curTag = null;

  function $(id) { return document.getElementById(id); }
  function collect() {
    var prompt = $('prompt');
    return {
      root: $('board'), lesson: $('lesson'), clip: $('boardClip'),
      tag: $('tag'), tagText: $('tagText'),
      prompt: prompt, promptText: $('promptText'),
      rules: Array.prototype.slice.call(prompt.querySelectorAll('.prompt__rule')),
      stage: $('stage'), figure: $('figure'), layer: $('layer'), burst: $('figBurst'),
      tray: $('tray'), gate: $('gate'), nextBtn: $('nextBtn'),
      endActions: $('endActions'), replayBtn: $('replayBtn')
    };
  }

  function round2(n) { return Math.round(n * 100) / 100; }
  function quiet(p) { if (p && p.catch) p.catch(function () {}); return p; }
  function h(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function ripple(ev, target) {
    var r = target.getBoundingClientRect();
    M.tapRipple((ev && ev.clientX) || (r.left + r.width / 2), (ev && ev.clientY) || (r.top + r.height / 2));
  }
  function shuffle(list) {
    var a = list.slice();
    for (var tries = 0; tries < 8; tries++) {
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      if (a.join() !== list.join()) break;
    }
    return a;
  }

  /* ---- placing DOM over the figure --------------------------------------------
     x, y in figure units; o.anchor: 'centre' (the default), 'top', 'left',
     'right', 'topleft'; o.w: a width in figure units. The anchor is GSAP's
     xPercent / yPercent: GSAP keeps those apart from x and y, so a card
     that slides in on y keeps its anchor. (A CSS `translate` would not
     survive: GSAP folds it into x and y the first time it moves the element,
     and the slide then overwrites it.) */
  var ANCHORS = { centre: [-50, -50], top: [-50, 0], left: [0, -50], right: [-100, -50], topleft: [0, 0], bottom: [-50, -100] };
  function anchor(el, a) {
    el.style.translate = 'none';
    if (global.gsap) global.gsap.set(el, { xPercent: a[0], yPercent: a[1] });
    else el.style.translate = a[0] + '% ' + a[1] + '%';
  }
  function place(el, x, y, o) {
    o = o || {};
    el.style.left = round2(x / VB_W * 100) + '%';
    el.style.top = round2(y / VB_H * 100) + '%';
    anchor(el, ANCHORS[o.anchor || 'centre'] || ANCHORS.centre);
    if (o.w != null) el.style.width = round2(o.w / VB_W * 100) + '%';
    return el;
  }
  /* A plain element in the layer, placed. */
  function piece(cls, x, y, o) {
    var e = h(o && o.tag || 'div', cls, dom.layer);
    place(e, x, y, o);
    return e;
  }

  /* ======================================================================
   * The section tag, on the board's top edge
   * ====================================================================== */
  function tag(key) {
    if (curTag === key) return Promise.resolve();
    curTag = key;
    var shown = dom.tag.classList.contains('is-on');
    var out = shown ? Flow.anim(Beats.tagOut(dom.tag)) : Promise.resolve();
    return out.then(function () {
      if (curTag !== key) return;
      dom.tagText.textContent = key ? T(key) : '';
      if (!key) { dom.tag.classList.remove('is-on'); return; }
      dom.tag.classList.add('is-on');
      return Flow.anim(Beats.tagIn(dom.tag));
    });
  }

  /* ======================================================================
   * The header line
   * ====================================================================== */
  var speaking = 0;
  function lineOf(text) {
    if (text && typeof text === 'object') return text;
    return { text: String(text), vo: null };
  }
  function keyed(key, repl) {
    return { text: global.I18n ? global.I18n.t(key, repl) : key, vo: key };
  }
  function hasText() { return dom.promptText.textContent.trim().length > 0; }

  /* ---- the line's clock ---------------------------------------------------
     A line is paced on this clock, not the wall's: its words on the header,
     the beats timed to its phrases, the turn from one of its sentences to
     the next. It stands still while the voice waits for the board (hear),
     so all of them wait with it, and go on together. */
  var heldMs = 0, holdFrom = 0;
  var HOLD_POLL = 40;     /* ms: how often a held line looks again           */
  function lineNow() {
    var t = performance.now();
    return t - heldMs - (holdFrom ? t - holdFrom : 0);
  }
  function holdLine() { if (!holdFrom) holdFrom = performance.now(); }
  /* at: the performance.now() it goes on from (the voice's, when it is
     heard a moment after it is started); now when not given */
  function freeLine(at) {
    if (!holdFrom) return;
    heldMs += Math.max(holdFrom, at == null ? performance.now() : at) - holdFrom;
    holdFrom = 0;
  }
  /* Resolves once the line's clock reaches t: at once under Skip. */
  function untilLine(t) {
    if (Flow.isFast()) return Promise.resolve();
    var left = t - lineNow();
    if (left <= 0) return Promise.resolve();
    return Flow.wait(holdFrom ? Math.min(left, HOLD_POLL) : left).then(function () { return untilLine(t); });
  }
  var lineClock = { now: lineNow, until: untilLine };

  /* The voice: a clip by key, if it has been recorded. Resolves true once it
     has played to its end, false when there is none. onStart(t) is told
     the moment on the line's clock that it is first HEARD -- the speaker's
     own latency included -- so the line's words can start with it.
       The voice waits for the board. A line said with cues (sayWith) hands
     in its gates first: for each phrase, whether the thing named before it
     is finished. When the voice reaches a phrase and that thing is still
     being acted out (a side still drawing, its number not yet in), the
     voice is cut just before the phrase and the line's clock stands still;
     both go on once the board has caught up. So a thing is named as it
     comes in -- never while the board is still busy with the one before. */
  var CUT_LEAD = 40;      /* ms before a held phrase's first word: the cut   */
  var CUT_FADE = 0.02;    /* s: the voice faded out, and in, round a hold    */
  var HOLD_MAX = 8000;    /* ms the voice ever waits for the board           */
  var gatesOf = {}, voiceGen = 0;
  function hear(key, onStart) {
    if (!key || !global.I18n || Flow.isFast()) return Promise.resolve(false);
    var I = global.I18n;
    var gates = gatesOf[key] || [];
    delete gatesOf[key];
    var mine = ++voiceGen;
    var done = false, ok = false, told = false, cutting = false, t0 = 0;
    function live() { return mine === voiceGen && !Flow.isFast(); }
    /* the clip from `ms` on; t0: the line's time at which its 0 is heard */
    function from(ms) {
      var on = false;
      quiet(I.say(key, {
        from: ms / 1000, fadeIn: ms ? CUT_FADE : 0,
        onStart: function (at) {
          on = true;
          if (holdFrom) { t0 = lineNow() - ms; freeLine(at); }
          else t0 = lineNow() + Math.max(0, at - performance.now()) - ms;
          if (!told) { told = true; if (onStart) onStart(t0); quiet(watch(0)); }
        }
      })).then(function (r) {
        if (cutting && mine === voiceGen) return;   /* our own hold: it goes on */
        if (!on) freeLine();
        done = true; ok = r;
      }, function () { freeLine(); done = true; });
    }
    /* each gate, as the voice reaches it */
    function watch(i) {
      var g = gates[i];
      if (!g) return;
      return untilLine(t0 + g.at - CUT_LEAD).then(function () {
        if (!live()) return;
        if (g.ready()) return watch(i + 1);
        cutting = true;
        holdLine();
        I.stop(CUT_FADE);
        var since = performance.now();
        function waiting() {
          if (!live() || g.ready() || performance.now() - since > HOLD_MAX) return;
          return Flow.wait(HOLD_POLL).then(waiting);
        }
        return waiting().then(function () {
          if (!live()) { freeLine(); return; }
          return Flow.wait(g.lead || 0);
        }).then(function () {
          if (!live()) { freeLine(); return; }
          from(g.at - CUT_LEAD);
          cutting = false;
          return watch(i + 1);
        }, function (err) { freeLine(); throw err; });
      });
    }
    from(0);
    function heard() {
      if (Flow.isFast()) { if (mine === voiceGen) { voiceGen++; I.stop(); } freeLine(); return false; }
      if (done) return ok;
      return Flow.wait(80).then(heard, function (err) {
        if (mine === voiceGen) { voiceGen++; I.stop(); }
        freeLine();
        throw err;
      });
    }
    return heard();
  }
  function voiceOf(line, onStart) { return line.vo ? hear(line.vo, onStart) : Promise.resolve(false); }
  /* A line's voice, and when its words should start: on the line's clock,
     the moment the voice is heard (now, when there is no voice). */
  function voiceAndStart(line) {
    var go;
    var start = new Promise(function (r) { go = r; });
    var heard = quiet(voiceOf(line, function (t) { go(t); }));
    if (heard && heard.then) heard.then(function () { go(null); }, function () { go(null); });
    return { heard: heard, start: start };
  }
  /* Where a phrase of a key's line is heard: ms into its clip, at the
     phrase's first word. null when the line has no timed clip. */
  function clipAt(key, phrase) {
    var I = global.I18n;
    var text = plain(T(key));
    var cues = I && I.cues ? I.cues(key, text) : null;
    var i = text.toLowerCase().indexOf(plain(phrase).toLowerCase());
    if (!cues || i < 0) return null;
    var w = (text.slice(0, i).match(/\S+\s*/g) || []).length;
    return cues[Math.min(w, cues.length - 1)];
  }

  /* ---- a line on its recording's clock ----------------------------------------
     A recorded line carries cues: when each of its words is heard. The words
     land on those, and a beat timed to a phrase lands on its word. A line
     with no recording is paced by the Typer. */
  var keyOfText = null, patterns = null;
  function plain(text) { return String(text).replace(/ /g, ' '); }
  function cuesFor(text, key) {
    var I = global.I18n;
    if (!I || !I.cues || !I.voiced) return null;
    if (key && I.voiced().indexOf(key) >= 0) return I.cues(key, plain(text));
    if (!keyOfText) {
      keyOfText = {}; patterns = [];
      I.voiced().forEach(function (k) {
        var s = I.t(k);
        keyOfText[s] = k;
        if (/\{\w+\}/.test(s)) {
          patterns.push({ key: k, re: new RegExp('^' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+?') + '$') });
        }
      });
    }
    var line = plain(text);
    var k2 = keyOfText[line];
    if (!k2) patterns.some(function (p) { if (p.re.test(line)) { k2 = p.key; return true; } });
    return k2 ? I.cues(k2, line) : null;
  }
  function wordAt(text, phrase) {
    var i = plain(text).toLowerCase().indexOf(plain(phrase).toLowerCase());
    if (i < 0) return 0;
    var cues = cuesFor(text);
    if (!cues) return i * global.Typer.TYPE_MS;
    var cuts = global.Typer.wordCuts(plain(text));
    for (var w = 0; w < cuts.length && w < cues.length; w++) if (i < cuts[w]) return cues[w];
    return cues[cues.length - 1];
  }
  var begun = { text: null, at: 0 };
  var awaiting = [];
  /* at: when the line's first word is heard, on the line's clock (now,
     when not given) -- a sentence's own, not the moment it was shown */
  function began(text, at) {
    begun = { text: text, at: at == null ? lineNow() : at };
    awaiting = awaiting.filter(function (w) {
      if (w.text !== text) return true;
      w.resolve(begun.at);
      return false;
    });
  }
  function lineBegins(text) {
    if (begun.text === text && lineNow() - begun.at < 100) return Promise.resolve(begun.at);
    return new Promise(function (resolve) { awaiting.push({ text: text, resolve: resolve }); });
  }
  /* fn, run as `phrase` is heard (or typed) in the line `text`. A line of
     several sentences is shown a sentence at a time, so the phrase is timed
     from the start of ITS sentence. */
  function onWord(text, phrase, fn) {
    var parts = sentencesOf(text), from = text;
    if (parts) {
      parts.some(function (s) {
        if (plain(s).toLowerCase().indexOf(plain(phrase).toLowerCase()) < 0) return false;
        from = s.trim();
        return true;
      });
    }
    return lineBegins(from)
      .then(function (t0) {
        var into = from === text ? wordAt(text, phrase) : Math.max(0, wordAt(text, phrase) - wordAt(text, from));
        return untilLine(t0 + into);
      })
      .then(fn);
  }
  /* The same by key: armed BEFORE the line is said. */
  function onPhrase(key, phrase, fn) {
    return quiet(onWord(T(key), phrase, fn));
  }
  function onVoice(say) {
    function reserve(text, over) {
      var key = text && typeof text === 'object' ? text.vo : null;
      text = text && typeof text === 'object' ? text.text : text;
      var cues = over ? null : cuesFor(text, key);
      var reveal = say.reserve(text, over || (cues ? { at: cues } : undefined));
      return function () { began(text); return reveal(); };
    }
    function said(text, over) { return reserve(text, over)(); }
    said.reserve = reserve;
    said.clear = say.clear;
    return said;
  }

  /* The verdict a line is said with: 'yes' tints it green, 'no' amber. */
  function tint(verdict) {
    dom.prompt.classList.toggle('is-yes', verdict === 'yes');
    dom.prompt.classList.toggle('is-no', verdict === 'no');
  }
  function showRules() {
    if (rulesOn) return;
    rulesOn = true;
    quiet(Flow.anim(Beats.rulesIn(dom.rules)));
  }
  /* The line laid out, the rules eased to where the new width puts them,
     then said. */
  function sayInHeader(text, over, start) {
    var before = dom.rules.map(function (r) { return r.getBoundingClientRect().left; });
    var reveal = sayPrompt.reserve(text, over);
    if (rulesOn) {
      dom.rules.forEach(function (r, i) {
        var shift = before[i] - r.getBoundingClientRect().left;
        if (Math.abs(shift) > 0.5) {
          M.set(r, { x: shift });
          M.to(r, { x: 0, duration: M.dur(0.42), ease: 'power2.inOut' });
        }
      });
    }
    showRules();
    return start ? start.then(reveal) : reveal();
  }
  /* One sentence on the header, replacing whatever was there. */
  function speak(text, verdict, along) {
    var line = lineOf(text);
    var mine = ++speaking;
    var gone = hasText() ? Flow.anim(Beats.lineOut(dom.promptText)) : Promise.resolve();
    return gone.then(function () {
      if (mine !== speaking) return;
      M.set(dom.promptText, { clearProps: 'opacity,transform,filter' });
      tint(verdict);
      var v = voiceAndStart(line);
      var said = sayInHeader(line, undefined, v.start.then(function (t) { return t == null ? null : untilLine(t); }));
      return Promise.all([said, v.heard, along ? along(line) : null]);
    });
  }

  /* A sentence ends at . ! or ? followed by a space or the end of the line
     (so a "4.8" is never cut in two). */
  var OUT_LEAD = 280;
  function sentencesOf(text) {
    var parts = String(text).match(/[\s\S]*?[.!?]+(?=\s|$)\s*/g);
    return parts && parts.length > 1 && parts.join('') === String(text) ? parts : null;
  }
  function bySentence(line, parts, verdict, along) {
    var acting = along ? quiet(along(line)) : null;
    var cues = cuesFor(line.text, line.vo);
    if (!cues) {
      var heard = null;
      var chain = parts.reduce(function (c, s, i) {
        return c.then(function (n) {
          if (i > 0 && n !== speaking) return n;
          var hold = i > 0 ? Flow.wait(BEAT) : Promise.resolve();
          return hold.then(function () {
            if (i > 0 && n !== speaking) return n;
            if (i === 0) began(line.text);
            var said = speak({ text: s, vo: null }, verdict);
            if (i === 0) heard = quiet(voiceOf(line));
            var mine = speaking;
            return said.then(function () { return mine; });
          });
        });
      }, Promise.resolve(speaking));
      return Promise.all([chain.then(function () { return heard; }), acting]);
    }
    var w = 0;
    var split = parts.map(function (s) {
      var n = (s.match(/\S+\s*/g) || []).length;
      var at2 = cues.slice(w, w + n);
      w += n;
      return { text: s, at: at2 };
    });
    /* A held phrase that opens a sentence: the sentence before it stays
       up while the voice waits, and the voice goes on only once the new
       sentence has taken its place. */
    var gates = gatesOf[line.vo] || [];
    function gateAt(ms) { return gates.filter(function (g) { return Math.abs(g.at - ms) < 1; })[0] || null; }
    split.forEach(function (s, i) { var g = i > 0 && gateAt(s.at[0]); if (g) g.lead = OUT_LEAD; });
    var mine = ++speaking;
    var gone = hasText() ? Flow.anim(Beats.lineOut(dom.promptText)) : Promise.resolve();
    return gone.then(function () {
      if (mine !== speaking) return;
      M.set(dom.promptText, { clearProps: 'opacity,transform,filter' });
      tint(verdict);
      var v = voiceAndStart(line);
      return v.start.then(function (t) {
        if (mine !== speaking) return Promise.all([v.heard, acting]);
        var t0 = t == null ? lineNow() : t;
        began(line.text, t0);
        var typed = split.reduce(function (chain, s, i) {
          return chain.then(function () {
            if (mine !== speaking) return;
            var g = i > 0 ? gateAt(s.at[0]) : null;
            var out = i === 0 ? Promise.resolve() :
              untilLine(t0 + s.at[0] - OUT_LEAD).then(function () {
                return g ? boardReady(g, mine) : null;
              }).then(function () {
                if (mine !== speaking) return;
                return Flow.anim(Beats.lineOut(dom.promptText));
              });
            return out.then(function () {
              if (mine !== speaking) return;
              M.set(dom.promptText, { clearProps: 'opacity,transform,filter' });
              var late = lineNow() - t0;
              began(s.text.trim(), t0 + s.at[0]);
              return sayInHeader(s.text.trim(), { at: s.at.map(function (c) { return Math.max(0, c - late); }) });
            });
          });
        }, Promise.resolve());
        return Promise.all([typed, v.heard, acting]);
      });
    });
  }

  /* Resolves once a gate's thing is finished (or the line is gone, or it
     has been waited on too long). */
  function boardReady(g, mine) {
    var since = performance.now();
    function check() {
      if (g.ready() || mine !== speaking || Flow.isFast() || performance.now() - since > HOLD_MAX) return;
      return Flow.wait(HOLD_POLL).then(check);
    }
    return check();
  }

  /* Every line comes through here: by key (its words and its clip), shown
     a sentence at a time. verdict: 'yes' | 'no' | none. along(line): acted
     out on the figure while it is said. Once it has been said, the
     spotlight it moved is let go a moment later (releaseSoon). */
  function say(key, verdict, along) {
    remindN++;
    return sayLine(key, verdict, along).then(function (r) { releaseSoon(); return r; });
  }
  function sayLine(key, verdict, along) {
    var line = typeof key === 'string' ? keyed(key) : lineOf(key);
    var parts = sentencesOf(line.text);
    if (!parts) return speak(line, verdict, along);
    parts = parts.map(function (s) { return s.trim(); });
    if (Flow.isFast()) {
      began(line.text);
      parts.forEach(function (s) { began(s); });
      return speak({ text: parts[parts.length - 1], vo: null }, verdict, along);
    }
    return bySentence(line, parts, verdict, along);
  }
  /* After a reason has been said, the instruction comes back to the header
     a moment later, said in its own clip -- unless another line has been
     said meanwhile, or open() says the activity is over. It goes through
     kit.say, as every other line does, so whoever has wrapped that (Swifty,
     js/swifty.js) talks while it is heard. */
  var remindN = 0;
  function remind(key, open) {
    var mine = ++remindN;
    return quiet(Flow.wait(LOOK).then(function () {
      if (mine !== remindN || (open && !open())) return;
      return kit.say(keyed(key));
    }));
  }
  function typedFor(text) {
    var cues = cuesFor(text);
    if (cues) return (cues[cues.length - 1] + global.Typer.WORD_IN * 2) / 1000;
    return text.length * global.Typer.TYPE_MS / 1000;
  }
  /* A line said by the voice alone; a line not yet recorded is given the
     time it would take, so the beats round it keep their pace. */
  var VO_MIN = 1600, VO_PACE = 65;
  function voiceOver(key) {
    if (Flow.isFast() || !global.I18n) return Flow.wait(0);
    var from = Date.now();
    var floor = Math.max(VO_MIN, global.I18n.t(key).length * VO_PACE);
    return hear(key).then(function (played) {
      if (!played) return Flow.wait(floor - (Date.now() - from));
    });
  }
  function clearPrompt() {
    sayPrompt.clear();
    rulesOn = false;
    tint(null);
    M.set(dom.rules, { opacity: 0, clearProps: 'transform' });
    M.set([dom.prompt, dom.promptText], { clearProps: 'opacity,transform,filter' });
  }
  /* The header emptied: the line and its rules go together. */
  function lineAway() {
    speaking++;
    if (!hasText() && !rulesOn) return Promise.resolve();
    return Flow.anim(Beats.lineOut(dom.prompt)).then(clearPrompt);
  }

  /* ======================================================================
   * The spotlight
   * ======================================================================
     As a line names a thing, that thing is lit and the rest of the board
     steps back; the words that name it are marked on the header.
       cue(key, phrase, targets, fn, o) arms one phrase of a line. Heard,
     fn() acts it out (draws the thing, brings it in), then the words are
     marked and `targets` lit: marks, groups, Geo shapes, cards -- or a
     function giving them, asked once fn() has made them.
       sayWith(key, verdict, cues, along) says a line with its cues
     ([phrase, targets, fn, o] each) and waits for every one of them: a cue
     the voice never reached (a skip, a cut) is run as the line ends, so
     nothing a line names is ever left unshown. Its cues take turns: one
     heard while the one before it is still being acted out (a side still
     being drawn, its number not yet in) waits for that to finish, so the
     things a line names come one at a time, each whole before the next.
       A lit thing keeps its own look, and its .is-spot class lifts it (a
     thicker outline, a ring round a card). Everything else is taken down:
     a figure mark by its fill- and stroke-opacity, which multiply with the
     opacity a beat revealed it with, so the two never fight; a card over
     the figure by a filter of opacity, for the same reason. The board
     comes back a moment after the line, at once when the learner's turn
     begins, and without a tween when it is wiped. */
  var SVGNS = 'http://www.w3.org/2000/svg';
  var SPOT_MARK = 0.26;   /* a figure mark stepped back: its fill and stroke */
  var SPOT_CARD = 0.34;   /* a card stepped back                             */
  var SPOT_SECS = 0.35;   /* the step back, and forward again                */
  var SPOT_HOLD = 900;    /* ms the light stays on once its line is over     */
  var CUE_LATE  = 300;    /* ms between the cues a line ended without        */
  var UNSEEN = /^(defs|clipPath|mask|title|desc|filter|linearGradient|radialGradient|pattern|marker|symbol|style|script)$/i;
  var faded = [], touched = [], lit = [], said = [];
  var spotGen = 0, holding = 0, holdGen = 0;

  /* Whatever a page hands in, as the elements it stands for. */
  function nodesOf(t, out) {
    out = out || [];
    if (!t || typeof t === 'string') return out;
    if (typeof t === 'function') return nodesOf(t(), out);
    if (t.nodeType === 1) { if (out.indexOf(t) < 0) out.push(t); return out; }
    if (typeof t.length === 'number') {
      Array.prototype.forEach.call(t, function (x) { nodesOf(x, out); });
      return out;
    }
    if (typeof t.els === 'function') return nodesOf(t.els(), out);
    return nodesOf(t.g || t.el || t.spot || null, out);
  }
  /* Never stepped back: what cannot be seen, a number in flight, a part
     already stood down by focusPart, a finger's hit area. */
  function aside(el) {
    if (UNSEEN.test(el.tagName)) return true;
    var c = el.classList;
    return c.contains('flyer') || c.contains('is-away') || c.contains('tg__hit') || c.contains('tg__dot-hit');
  }
  /* What steps back while `on` is lit: on the figure and over it, every
     branch that holds nothing lit, taken whole. */
  function backSet(on) {
    var out = [];
    function walk(el) {
      if (on.indexOf(el) >= 0 || aside(el)) return;
      if (!on.some(function (n) { return el.contains(n); })) { out.push(el); return; }
      Array.prototype.forEach.call(el.children, walk);
    }
    Array.prototype.forEach.call(dom.figure.children, function (root) {
      if (root !== dom.burst && !UNSEEN.test(root.tagName)) Array.prototype.forEach.call(root.children, walk);
    });
    Array.prototype.forEach.call(dom.layer.children, walk);
    return out;
  }
  function isMark(n) { return n.namespaceURI === SVGNS; }
  /* A card's own filter (a drop shadow), kept under the step back. */
  function cardFilter(n, k) {
    if (n.spotBase == null) {
      var f = global.getComputedStyle(n).filter;
      n.spotBase = !f || f === 'none' ? '' : f + ' ';
    }
    return n.spotBase + 'opacity(' + k + ')';
  }
  function clearSpot(n) {
    var i = touched.indexOf(n);
    if (i >= 0) touched.splice(i, 1);
    if (isMark(n)) {
      n.style.removeProperty('fill-opacity');
      n.style.removeProperty('stroke-opacity');
    } else {
      n.style.removeProperty('filter');
      n.spotBase = null;
    }
  }
  function fadeTo(n, back) {
    var mark = isMark(n);
    var k = back ? (mark ? SPOT_MARK : SPOT_CARD) : 1;
    var to = mark ? { fillOpacity: k, strokeOpacity: k } : { filter: cardFilter(n, k) };
    if (!mark && !n.style.filter) n.style.filter = cardFilter(n, 1);
    if (touched.indexOf(n) < 0) touched.push(n);
    to.duration = M.dur(SPOT_SECS);
    to.ease = back ? 'power2.out' : 'power2.inOut';
    to.overwrite = 'auto';
    if (!back) to.onComplete = function () { if (faded.indexOf(n) < 0) clearSpot(n); };
    M.to(n, to);
  }

  /* `targets` lit, and the rest of the board stepped back. */
  function spot(targets) {
    if (!dom) return;
    var on = nodesOf(targets).filter(function (n) { return n.isConnected; });
    if (!on.length) return;
    spotGen++;
    lit.forEach(function (n) { if (on.indexOf(n) < 0) n.classList.remove('is-spot'); });
    on.forEach(function (n) { n.classList.add('is-spot'); });
    lit = on;
    var want = backSet(on);
    faded = faded.filter(function (n) {
      if (want.indexOf(n) >= 0) return true;
      if (!n.isConnected) { clearSpot(n); return false; }
      /* a mark inside a branch now stepping back as a whole already
         matches it (a card would be dimmed twice: it comes forward) */
      if (isMark(n) && want.some(function (w) { return w !== n && w.contains(n); })) return true;
      fadeTo(n, false);
      return false;
    });
    want.forEach(function (n) {
      if (faded.indexOf(n) >= 0) return;
      faded.push(n);
      fadeTo(n, true);
    });
  }
  /* The whole board back, and the light off. */
  function unspot() {
    unmark();
    if (!lit.length && !faded.length) return;
    spotGen++;
    lit.forEach(function (n) { n.classList.remove('is-spot'); });
    lit = [];
    var back = faded;
    faded = [];
    back.forEach(function (n) { if (n.isConnected) fadeTo(n, false); else clearSpot(n); });
  }
  /* The same at once, with nothing left inline: the board is being wiped. */
  function spotDrop() {
    spotGen++;
    unmark();
    lit.forEach(function (n) { n.classList.remove('is-spot'); });
    lit = [];
    faded = [];
    var all = touched.slice();
    if (all.length && global.gsap) global.gsap.killTweensOf(all, 'fillOpacity,strokeOpacity,filter');
    all.forEach(clearSpot);
  }
  /* The light let go a moment after its line -- unless another thing has
     been lit meanwhile, or a line with cues of its own is still going. */
  function releaseSoon() {
    if (holding > 0 || (!lit.length && !faded.length)) return;
    var mine = spotGen;
    quiet(Flow.wait(SPOT_HOLD).then(function () { if (mine === spotGen) unspot(); }));
  }

  /* The words that name the lit thing, marked on the header. ink: 'blue',
     'green' (a part's own colour); orange when none is given. */
  function mark(phrase, ink) {
    unmark();
    if (!dom || !phrase) return;
    var words = Array.prototype.slice.call(dom.promptText.querySelectorAll('.type .txt .wd'));
    var want = plain(phrase).toLowerCase().trim();
    var text = plain(words.map(function (w) { return w.textContent; }).join('')).toLowerCase();
    var from = text.indexOf(want);
    if (!want || from < 0) return;
    var to = from + want.length, at = 0;
    words.forEach(function (w) {
      var all = w.textContent.length, core = w.textContent.replace(/\s+$/, '').length;
      if (at < to && at + core > from) {
        w.classList.add('is-said');
        if (ink) w.setAttribute('data-ink', ink);
        said.push(w);
      }
      at += all;
    });
  }
  function unmark() {
    said.forEach(function (w) { w.classList.remove('is-said'); w.removeAttribute('data-ink'); });
    said = [];
  }

  /* One phrase of a line, armed before the line is said. Hands back
     { heard, fire, fired, done }: fire() runs it now, if it has not run
     yet; done settles once what it acted out is over (never, if that
     failed). after: the cue before it in the same line -- heard while
     that one is not done, this one waits for it. */
  function cue(key, phrase, targets, fn, o, after) {
    o = o || {};
    var c = { fired: false, out: null, phrase: phrase, isDone: false };
    var over;
    c.done = new Promise(function (resolve) { over = resolve; });
    c.done.then(function () { c.isDone = true; });
    if (plain(T(key)).toLowerCase().indexOf(plain(phrase).toLowerCase()) < 0 && global.console) {
      global.console.warn('[cue] "' + phrase + '" is not in ' + key);
    }
    c.fire = function () {
      if (c.fired) return c.out;
      c.fired = true;
      var r;
      try { r = fn ? fn() : null; } catch (e) { r = Promise.reject(e); }
      mark(phrase, o.ink);
      spot(targets);
      c.out = Promise.resolve(r);
      c.out.then(over, function () {});
      return c.out;
    };
    c.heard = onPhrase(key, phrase, function () {
      return after ? after.done.then(c.fire) : c.fire();
    });
    return c;
  }
  /* A line said with its cues; resolves once it has been said and every
     cue has run. Said through the kit, so whatever wraps the kit's say
     (Swifty's moods) hears it too. */
  function sayWith(key, verdict, cues, along) {
    var before = null;
    var armed = (cues || []).filter(Boolean).map(function (c) {
      before = cue(key, c[0], c[1], c[2], c[3], before);
      return before;
    });
    var gen = holdGen, held = true;
    holding++;
    /* the voice's gates: each phrase waits for the thing named before it */
    var open = true;
    var gates = armed.map(function (c, i) {
      var at = i > 0 ? clipAt(key, c.phrase) : null;
      if (at == null) return null;
      var prev = armed[i - 1];
      return { at: at, ready: function () { return !open || prev.isDone; } };
    }).filter(Boolean).sort(function (a, b) { return a.at - b.at; });
    if (gates.length) gatesOf[key] = gates;
    function letGo() {
      open = false;
      if (gatesOf[key] === gates) delete gatesOf[key];
      if (!held) return;
      held = false;
      if (gen === holdGen) holding = Math.max(0, holding - 1);
    }
    return kit.say(key, verdict, along).then(function (r) {
      open = false;
      return armed.reduce(function (p, c) {
        return p.then(function () { return c.fired ? c.out : Flow.wait(CUE_LATE).then(c.fire); });
      }, Promise.resolve()).then(function () { return r; });
    }).then(function (r) { letGo(); releaseSoon(); return r; },
            function (e) { letGo(); throw e; });
  }

  /* ======================================================================
   * Skip -- the learner's, not the dev bar's
   * ======================================================================
     There is no Skip button on screen any more (the opening's went too), so
     nothing in the game calls skipBeat() now; it stays for whatever asks.
     Called, it lands everything moving
     on its last frame and runs on at speed to the next thing the learner
     has to do -- where it stops, so a question is never answered for them
     and a new scene starts at its own pace. It does nothing while the
     learner has a turn open (gates > 0). (The dev bar's skip, devnav.js,
     runs past questions on purpose.) */
  var gates = 0, userSkip = false, lessonLive = false;
  function gateOpen() { gates++; }
  function gateClose() { gates = Math.max(0, gates - 1); }
  /* A learner's skip ends where the learner's turn begins -- and the whole
     board is theirs again. */
  function yourTurn() {
    unspot();
    if (userSkip) { userSkip = false; Flow.resume(); }
  }
  /* The learner's turn: fn() is the wait (a dropdown asked, two points to
     join); Skip is put away until it is over. */
  function turn(fn) {
    yourTurn();
    gateOpen();
    var p;
    try { p = Promise.resolve(fn()); } catch (e) { gateClose(); throw e; }
    return p.then(function (r) { gateClose(); return r; }, function (e) { gateClose(); throw e; });
  }
  function skipBeat() {
    if (!lessonLive || gates > 0 || Flow.isFast()) return;
    userSkip = true;
    Beats.sfx('click');
    Flow.skip();
  }
  /* The lesson is over: no more Skip. */
  function lessonOver() { lessonLive = false; }

  /* ======================================================================
   * The end of a page: Next
   * ======================================================================
     Every page -- each explanation and each activity -- ends on the Next
     button. Once its last line has been said and its last mark drawn, the
     whole board comes back from the spotlight, Next pops in at the panel's
     foot (and breathes once it is in), and the lesson waits for it to be
     pressed. A dev-bar Skip runs on to here and stops: Flow.once waits for
     a real press. autoTurn, below, is the page that turns itself, for
     anything that ever wants one. */
  function handOver() {
    unspot();
    var btn = dom.nextBtn;
    note(at, page);
    announce();
    if (seek > 0) {
      seek--;
      turned();
      if (!seek) Flow.resume();
      return Promise.resolve();
    }
    yourTurn();
    Flow.resume();
    gateOpen();
    M.button3d(btn, { edge: 5 });
    var waiting = true;
    btn.classList.remove('is-waiting');
    var pop = Beats.controlIn(btn);
    quiet(Flow.anim(pop).then(function () { if (waiting) btn.classList.add('is-waiting'); }));
    return Flow.once(btn).then(function () {
      waiting = false;
      btn.classList.remove('is-waiting');
      if (pop && pop.progress) pop.progress(1);
      Beats.sfx('click');
      if (global.GameAudio && global.GameAudio.wake) global.GameAudio.wake();
      turned();
      return Flow.anim(Beats.controlOut(btn));
    }).then(function () { gateClose(); }, function (e) { waiting = false; gateClose(); throw e; });
  }
  function autoTurn(ms) {
    note(at, page);
    announce();
    if (seek > 0) {
      seek--;
      turned();
      if (!seek) Flow.resume();
      return Promise.resolve();
    }
    yourTurn();
    Flow.resume();
    return Flow.wait(ms == null ? AUTO_TURN : ms).then(turned);
  }

  /* ======================================================================
   * Praise
   * ====================================================================== */
  function celebrate() {
    Beats.sfx('cheer');
    quiet(Flow.anim(Beats.confettiRain(dom.clip)));
  }
  /* A burst beside a right answer, in the figure's units. */
  function burstAt(x, y) {
    quiet(Flow.anim(Beats.confetti(dom.burst, x, y)));
  }

  /* ======================================================================
   * The names to drag, and the boxes they go in
   * ====================================================================== */
  /* The tray: placed over the stage at (x, y) figure units, a row (the
     default) or a column. */
  function trayAt(x, y, o) {
    o = o || {};
    dom.tray.className = 'tray' + (o.column ? ' tray--column' : '');
    place(dom.tray, x, y, { anchor: o.anchor || 'centre' });
    return dom.tray;
  }
  function buildChips(names) {
    dom.tray.textContent = '';
    chips = names.map(function (name) {
      var b = h('button', 'chip', dom.tray);
      b.type = 'button';
      b.textContent = T(name);
      b.dataset.name = name;
      b.setAttribute('aria-label', T('a11yChip', { name: T(name) }));
      M.set(b, { opacity: 0 });
      return b;
    });
    return chips;
  }

  /* Names dragged into boxes, in any order.
       o.targets: [{ box (Geo.box), name, onRight() -> promise }]
       o.onWrong(name, target, tries) -> promise
       o.group: the figure group made live while the boxes take drops
     A name released over a box answers it: the right one flies in and is
     set inside, the box turns green with a burst, and its line is said
     (every name waits); a wrong one slides home while the box shakes amber
     and the reason is said. A name can also be picked with a tap and put
     down with a tap on a box. Resolves { tries, auto } once every box is
     filled; a skip fills them for the learner. */
  function dragMatch(o) {
    yourTurn();
    gateOpen();
    var list = chips.slice();
    var targets = o.targets.map(function (t) { return { box: t.box, name: t.name, onRight: t.onRight, done: false }; });
    var left = targets.length, live = true, busy = false, press = null, picked = null;
    var tries = 0, auto = false, touched = false, stopHand = null;

    function open() { return targets.filter(function (t) { return !t.done; }); }
    function boxClient(t) {
      var r = t.box.rect.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }
    function under(x, y) {
      var best = null, bestD = Infinity;
      targets.forEach(function (t) {
        var b = boxClient(t);
        if (Math.abs(x - b.x) < b.w * 0.62 && Math.abs(y - b.y) < b.h * 1.25) {
          var d = Math.abs(x - b.x) + Math.abs(y - b.y);
          if (d < bestD) { best = t; bestD = d; }
        }
      });
      return best;
    }
    function nearOff() { targets.forEach(function (t) { t.box.rect.classList.remove('is-near'); }); }
    function flyChip(chip, t) {
      chip.classList.add('is-done');
      chip.classList.remove('is-picked', 'is-lifted');
      var c = chip.getBoundingClientRect(), b = boxClient(t);
      quiet(Flow.anim(Beats.chipDock(chip, b.x - (c.left + c.width / 2), b.y - (c.top + c.height / 2))));
    }
    function accept(chip, t) {
      t.done = true; left--;
      flyChip(chip, t);
      t.box.text.textContent = T(t.name);
      burstAt(t.box.centre.x, t.box.centre.y - 6);
      busy = true;
      quiet(Promise.all([Flow.anim(Beats.boxRight(t.box)), t.onRight ? t.onRight() : null]).then(function () {
        busy = false;
        if (!left) dom.gate.dispatchEvent(new MouseEvent('click'));
      }, function () { busy = false; }));
    }
    function refuse(chip, t) {
      busy = true;
      chip.classList.remove('is-picked', 'is-lifted');
      quiet(Flow.anim(Beats.chipHome(chip)));
      var said = o.onWrong ? o.onWrong(chip.dataset.name, t, tries) : null;
      quiet(Promise.all([Flow.anim(Beats.markWrong(t.box.rect)), said]).then(function () {
        t.box.rect.classList.remove('is-wrong');
        busy = false;
      }, function () { t.box.rect.classList.remove('is-wrong'); busy = false; }));
    }
    function judge(chip, t) {
      if (!t || t.done) { quiet(Flow.anim(Beats.chipHome(chip))); return; }
      tries++;
      if (chip.dataset.name === t.name) accept(chip, t);
      else refuse(chip, t);
    }
    function moved() {
      touched = true;
      if (stopHand) { stopHand(); stopHand = null; }
    }
    function onDown(ev) {
      if (!live || busy || press) return;
      var chip = ev.currentTarget;
      if (chip.classList.contains('is-docked') || chip.classList.contains('is-done')) return;
      if (ev.cancelable) ev.preventDefault();
      press = { chip: chip, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, moved: false };
      try { chip.setPointerCapture(ev.pointerId); } catch (e) {}
      chip.classList.add('is-lifted');
      moved();
    }
    function onMove(ev) {
      if (!press || ev.pointerId !== press.id) return;
      var dx = ev.clientX - press.x0, dy = ev.clientY - press.y0;
      if (Math.abs(dx) + Math.abs(dy) > 4) press.moved = true;
      M.set(press.chip, { x: dx, y: dy });
      var t = under(ev.clientX, ev.clientY);
      targets.forEach(function (x) { x.box.rect.classList.toggle('is-near', x === t && !x.done); });
    }
    function onUp(ev) {
      if (!press || ev.pointerId !== press.id) return;
      var p = press; press = null;
      var chip = p.chip;
      nearOff();
      chip.classList.remove('is-lifted');
      if (!p.moved) {
        picked = picked === chip ? null : chip;
        list.forEach(function (c) { c.classList.toggle('is-picked', c === picked); });
        return;
      }
      if (!live || busy) { quiet(Flow.anim(Beats.chipHome(chip))); return; }
      picked = null;
      list.forEach(function (c) { c.classList.remove('is-picked'); });
      judge(chip, under(ev.clientX, ev.clientY));
    }
    function onCancel(ev) {
      if (press && ev.pointerId === press.id) {
        var chip = press.chip; press = null;
        chip.classList.remove('is-lifted');
        nearOff();
        quiet(Flow.anim(Beats.chipHome(chip)));
      }
    }
    function onBoxTap(ev) {
      if (!live || busy || !picked) return;
      moved();
      var t = targets.filter(function (x) { return x.box.rect === ev.currentTarget; })[0];
      var chip = picked; picked = null;
      chip.classList.remove('is-picked');
      if (t && !t.done) judge(chip, t);
    }

    list.forEach(function (c) { c.addEventListener('pointerdown', onDown); });
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    targets.forEach(function (t) { t.box.rect.addEventListener('click', onBoxTap); });
    if (o.group) o.group.classList.add('is-live');

    /* the hand shows the move if nothing happens for a while */
    quiet(Flow.wait(NUDGE_AFTER).then(function () {
      if (live && !touched && open().length) stopHand = W.dragGuide(dom.tray, open()[0].box.rect);
    }));

    function off() {
      live = false;
      if (stopHand) { stopHand(); stopHand = null; }
      list.forEach(function (c) {
        c.removeEventListener('pointerdown', onDown);
        c.classList.remove('is-picked', 'is-lifted');
      });
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      targets.forEach(function (t) { t.box.rect.removeEventListener('click', onBoxTap); });
      nearOff();
      if (o.group) o.group.classList.remove('is-live');
    }
    return Flow.once(dom.gate, { auto: true }).then(function () {
      if (left) {          /* a skip: the right names put in for the learner */
        auto = true;
        open().forEach(function (t) {
          t.done = true;
          t.box.text.textContent = T(t.name);
          Beats.boxPut(t.box);
          var chip = list.filter(function (c) { return c.dataset.name === t.name; })[0];
          if (chip) { chip.classList.add('is-docked', 'is-done'); chip.classList.remove('is-picked', 'is-lifted'); }
        });
        left = 0;
      }
      off();
      gateClose();
      return { tries: tries, auto: auto };
    }, function (err) { off(); gateClose(); throw err; });
  }

  /* ======================================================================
   * The answers to tap
   * ====================================================================== */
  /* A column of answer cards at (x, y) (its top-left), w wide, in figure
     units; they slide in one by one. */
  function offerChoices(labels, o) {
    o = o || {};
    var host = piece('opts', o.x == null ? 600 : o.x, o.y == null ? 90 : o.y, { anchor: 'topleft', w: o.w == null ? 340 : o.w });
    host.setAttribute('role', 'group');
    host.setAttribute('aria-label', T('a11yAnswers'));
    choiceBtns = labels.map(function (text) {
      var b = h('button', 'choice', host);
      b.type = 'button';
      global.MathText.write(b, text);
      b.dataset.name = text;
      M.button3d(b, { edge: 4 });
      return b;
    });
    return Flow.anim(Beats.optsIn(choiceBtns)).then(function () { return choiceBtns; });
  }
  /* One of several buttons pressed: resolves with its index. Under Skip,
     `opts.answer`. */
  function askChoice(buttons, opts) {
    var o = opts || {};
    var picked = -1, live = true;
    function onPick(ev) {
      if (!live) return;
      live = false;
      picked = buttons.indexOf(ev.currentTarget);
      ripple(ev, ev.currentTarget);
      dom.gate.dispatchEvent(new MouseEvent('click'));
    }
    function off() {
      live = false;
      buttons.forEach(function (b) { b.removeEventListener('click', onPick); });
    }
    buttons.forEach(function (b) { b.addEventListener('click', onPick); });
    return Flow.once(dom.gate, { auto: true }).then(
      function () { off(); if (picked < 0) picked = (o.answer == null ? 0 : o.answer); return picked; },
      function (err) { off(); throw err; });
  }
  /* Asked until right: a wrong press is shaken amber, its reason said
     (o.onWrong(i, tries), awaited while every card waits) and struck out;
     the right one goes green and the rest step back. Resolves { tries, auto }. */
  function askUntilRight(buttons, right, o) {
    o = o || {};
    var tries = 0;
    yourTurn();
    gateOpen();
    function round() {
      var open = buttons.filter(function (b) { return !b.classList.contains('is-struck'); });
      return askChoice(open, { answer: open.indexOf(buttons[right]) }).then(function (i) {
        var btn = open[i];
        var auto = Flow.isFast() && tries === 0;
        tries++;
        if (btn === buttons[right]) {
          buttons.forEach(function (b) { b.classList.add('is-done'); });
          quiet(Flow.anim(M.focus(btn, buttons, { opacity: 0.4 })));
          return Flow.anim(Beats.choiceRight(btn)).then(function () { return { tries: tries, auto: auto }; });
        }
        var shook = Flow.anim(Beats.choiceWrong(btn));
        buttons.forEach(function (b) { b.classList.add('is-done'); });
        var said = o.onWrong ? quiet(o.onWrong(buttons.indexOf(btn), tries)) : null;
        return Promise.all([shook, said]).then(function () {
          btn.classList.remove('is-wrong');
          btn.classList.add('is-struck');
          return Flow.wait(SHORT);
        }).then(function () {
          /* the cards come back to life only once they are listening again */
          buttons.forEach(function (b) { b.classList.remove('is-done'); });
          return round();
        });
      });
    }
    return round().then(function (r) { gateClose(); return r; }, function (e) { gateClose(); throw e; });
  }

  /* A rule by key ("= ½ × {b} × {h}"), as HTML: the fraction stood up and
     {b} / {h} set as the words Base and Height in their marks' colours. */
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function ruleHtml(key) {
    var html = global.MathText ? global.MathText.html(T(key)) : esc(T(key));
    return html
      .replace('{b}', '<span class="f-base">' + esc(T('lblBase')) + '</span>')
      .replace('{h}', '<span class="f-height">' + esc(T('lblHeight')) + '</span>');
  }

  /* ======================================================================
   * Steps
   * ====================================================================== */
  /* Each step called in turn, with nothing passed in, once the one before
     it has settled: a page is written as a list of beats. */
  function seq(steps) {
    return steps.reduce(function (p, f) { return p.then(function () { return f ? f() : null; }); }, Promise.resolve());
  }

  /* ======================================================================
   * The figure as a whole, and a scene over
   * ====================================================================== */
  /* Mid-scene: the figure in `group`, the cards and the names faded out and
     taken away; the header stays for the next line to replace. */
  function clearStage(group) {
    if (W && W.handsOff) W.handsOff();
    var kids = group ? Array.prototype.slice.call(group.childNodes) : [];
    var cards = Array.prototype.slice.call(dom.layer.children);
    var tray = dom.tray.hasAttribute('hidden') ? null : Flow.anim(Beats.trayOut(dom.tray, chips));
    spotGen++;
    return Promise.all([Flow.anim(Beats.clearFigure(kids)), Flow.anim(Beats.cardOut(cards)), tray]).then(function () {
      spotDrop();
      if (group) group.textContent = '';
      resetLayer();
      resetTray();
    });
  }
  function figureParts() {
    return sections.reduce(function (all, s) { return s.parts ? all.concat(s.parts()) : all; }, []);
  }
  function clearInline(els) {
    M.set(els, { clearProps: 'opacity,transform,strokeWidth' });
    els.forEach(function (p) {
      if (!p.style) return;
      p.style.strokeDasharray = '';
      p.style.strokeDashoffset = '';
    });
  }
  function resetFigure() {
    sections.forEach(function (s) { if (s.reset) s.reset(); });
    dom.burst.textContent = '';
    var defs = dom.figure.querySelector('#maskDefs');
    if (defs) defs.textContent = '';
    clearInline([dom.figure].concat(Array.prototype.slice.call(dom.figure.querySelectorAll('*'))));
  }
  function resetLayer() {
    dom.layer.textContent = '';
    choiceBtns = [];
  }
  function resetTray() {
    dom.tray.setAttribute('hidden', '');
    dom.tray.textContent = '';
    dom.tray.className = 'tray';
    chips = [];
  }
  /* Everything on the board taken away -- the line, the figure, the cards,
     the names -- and handed back to rest. Every scene opens with it. */
  function wipeBoard() {
    if (W && W.handsOff) W.handsOff();
    var line = lineAway();
    var figure = Flow.anim(Beats.clearFigure(figureParts().filter(function (g) { return !g.hasAttribute('hidden'); })));
    var cards = Flow.anim(Beats.cardOut(Array.prototype.slice.call(dom.layer.children)));
    var tray = dom.tray.hasAttribute('hidden') ? null : Flow.anim(Beats.trayOut(dom.tray, chips));
    spotGen++;
    return Promise.all([line, figure, cards, tray]).then(function () {
      spotDrop();
      clearPrompt();
      resetFigure();
      resetLayer();
      resetTray();
    });
  }

  /* ======================================================================
   * The lesson's scenes and the sections that bring them
   * ====================================================================== */
  var SCENES = [];
  var sections = [];

  function addSection(spec) {
    if (!spec || !spec.scenes) return;
    spec.first = SCENES.length;
    spec.count = spec.scenes.length;
    sections.push(spec);
    spec.scenes.forEach(function (sc) { SCENES.push(sc); });
    if (dom && spec.build) spec.build(kit);
  }

  var at = 0, page = 0, seen = [], seek = 0, seekIn = -1, watchers = [];
  function note(scene, p) { if (!(seen[scene] > p + 1)) seen[scene] = p + 1; }
  function turned() { page++; announce(); }
  function announce() {
    if (!SCENES[at]) return;
    var where = { scene: at, scenes: SCENES.length, name: SCENES[at].name, page: page, pages: seen.slice() };
    watchers.forEach(function (fn) { try { fn(where); } catch (e) {} });
  }
  function play(from) {
    var chain = Promise.resolve();
    for (var i = from || 0; i < SCENES.length; i++) chain = chain.then(enter(i));
    return chain;
  }
  function enter(i) {
    return function () {
      at = i; page = 0;
      note(i, 0);
      if (seek && i !== seekIn) { seek = 0; Flow.resume(); }
      if (userSkip) { userSkip = false; Flow.resume(); }
      announce();
      return SCENES[i].play();
    };
  }

  function rewind() {
    if (W && W.handsOff) W.handsOff();
    if (sayPrompt) sayPrompt.clear();
    speaking++;
    awaiting = [];
    begun = { text: null, at: 0 };
    if (global.I18n) global.I18n.stop();
    voiceGen++;
    freeLine();
    gatesOf = {};
    holdGen++;
    holding = 0;
    spotDrop();
    curTag = null;
    gates = 0;
    userSkip = false;
    dom.tag.classList.remove('is-on');
    dom.tagText.textContent = '';
    dom.endActions.setAttribute('hidden', '');
    dom.nextBtn.setAttribute('hidden', '');
    dom.nextBtn.classList.remove('is-waiting');
    clearPrompt();
    resetFigure();
    resetLayer();
    resetTray();
    var conf = dom.clip.querySelector('.confetti');
    if (conf) conf.parentNode.removeChild(conf);
    M.set([dom.tag, dom.prompt, dom.promptText, dom.replayBtn, dom.nextBtn, dom.figure, dom.layer],
          { clearProps: 'opacity,transform,filter' });
    anchor(dom.tag, ANCHORS.centre);
  }

  function init() {
    if (dom) return dom;
    dom = collect();
    sayPrompt = onVoice(global.Typer.create($('promptType'), { fit: true, clock: lineClock }));
    anchor(dom.tag, ANCHORS.centre);   /* centred on the board's top edge */
    sections.forEach(function (s) { if (s.build) s.build(kit); });
    return dom;
  }

  var started = false;
  function runFrom(index, wanted) {
    if (!dom) init();
    if (Pages.beforeRun) Pages.beforeRun();
    started = true;
    lessonLive = true;
    index = Math.max(0, Math.min(SCENES.length - 1, index | 0));
    seek = Math.max(0, wanted | 0);
    seekIn = index;
    Flow.reset();
    rewind();
    return Flow.run(function () {
      if (seek > 0) Flow.skip();
      return play(index);
    });
  }
  function run() { return runFrom(0, 0); }

  /* ---- what a section needs ------------------------------------------------- */
  var kit = {
    BEAT: BEAT, SHORT: SHORT, LOOK: LOOK, AUTO_TURN: AUTO_TURN, NUDGE_AFTER: NUDGE_AFTER, VB_W: VB_W, VB_H: VB_H,
    dom: function () { return dom; },
    round2: round2, shuffle: shuffle, quiet: quiet, ripple: ripple, h: h, place: place, piece: piece,
    tag: tag, say: say, keyed: keyed, hear: hear, voiceOver: voiceOver, typedFor: typedFor,
    onWord: onWord, onPhrase: onPhrase, lineAway: lineAway, clearPrompt: clearPrompt,
    spot: spot, unspot: unspot, cue: cue, sayWith: sayWith, mark: mark,
    handOver: handOver, autoTurn: autoTurn, wipeBoard: wipeBoard, clearStage: clearStage,
    seq: seq, remind: remind, ruleHtml: ruleHtml,
    celebrate: celebrate, burstAt: burstAt,
    trayAt: trayAt, buildChips: buildChips, chips: function () { return chips; }, dragMatch: dragMatch,
    offerChoices: offerChoices, choices: function () { return choiceBtns; }, askChoice: askChoice, askUntilRight: askUntilRight,
    clearInline: clearInline,
    turn: turn, yourTurn: yourTurn, lessonOver: lessonOver, skipBeat: skipBeat,
    sceneIndex: function (name) { for (var i = 0; i < SCENES.length; i++) if (SCENES[i].name === name) return i; return -1; }
  };

  var Pages = global.Pages = {
    init: init,
    addSection: addSection,
    kit: kit,
    run: run,
    runFrom: runFrom,
    rewind: rewind,
    skipBeat: skipBeat,
    beforeRun: null,
    started: function () { return started; },
    levels: function () { return SCENES.map(function (s) { return s.name; }); },
    skills: function () { return [{ first: 0, name: T('pageTitle'), n: 1 }]; },
    level: function () { return at; },
    page: function () { return page; },
    pages: function () { return seen.slice(); },
    onLevel: function (fn) {
      if (typeof fn !== 'function') return;
      watchers.push(fn);
      if (SCENES[at]) fn({ scene: at, scenes: SCENES.length, name: SCENES[at].name, page: page, pages: seen.slice() });
    },
    dom: function () { return dom; }
  };
})(window);
