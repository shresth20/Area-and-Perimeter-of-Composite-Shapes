/* ==========================================================================
 * comp.js -- composite shapes on the board, and what the learner does to them
 * --------------------------------------------------------------------------
 * Every figure in this lesson is made of rectangles, laid out in CENTIMETRES
 * and set on the board through a frame { x, y, k }: its top-left corner in
 * figure units and k units to a centimetre. So a page names its corners the
 * way the storyboard does ("the square is 5 cm") and nothing drifts.
 *
 *   C.frame(x, y, k)            -> f; f(cx, cy) is a point in figure units
 *   C.L(f)                      the 5 x 9 rectangle with the 5 x 5 square
 *   C.side(host, a, b, o)       a length: its words beside its side, the
 *                               side lit while it is named -- C.sideIn,
 *                               C.sideRest, C.sideLight, C.sideText;
 *                               o.dashed: a gap across a shape
 *   C.beat(els, times)          words in a card beating, crisp (no glow)
 *   C.measuresL(host, s, o)     the L's lengths, made with C.side
 *   C.zone(host, pts, tone)     a region picked out while it is named;
 *                               C.zoneIn / zoneOut / flashZones
 *   C.hollow(host, out, in, o)  a shape with a hole in it (evenodd)
 *   C.dim(host, a, b, o)        an inside dimension: arrows both ends, a word
 *   C.areaText(host, at, a, b, n, o)   "5 x 9" over "= 45 cm2" in a part
 *   C.idea(x, y, key, o)        a key-idea card, its *word* in orange
 *   C.sumCard(x, y, o)          "Perimeter =", the sides added as they come
 *   C.fly(text, from, to)       a number flown from the figure into a card
 *   C.sumIn(sum, terms, each)   several numbers flown into it, one by one
 *
 * What the voice explains, shown on the figure:
 *   C.takeAway(host, o)         "9 - 5": the 5 laid over the 9, what is left
 *                               of it carried to the side it measures
 *   C.multiply(part, a, d, k)   "5 x 9": the part ruled into 1 cm squares
 *   C.ring(host, pts, lens, outs)   the length of every side of an outline
 *   C.perimeter(host, o)        a perimeter asked outright, in three tries
 *
 * The learner's turns, each resolving { tries, auto } (auto: a dev-bar skip
 * answered it; the learner's Skip never does -- pages.js turn()):
 *   C.dragSnap(o)    drag a piece onto its dashed place
 *   C.tapSides(o)    tap the sides of a boundary, going round
 *   C.joinPoints(g, a, b, o)   join two glowing points with a line
 *   C.tapPart(o)     tap the named part of a cut shape
 *
 * Load order: pages.js -> comp.js -> sections
 * ========================================================================== */
(function (global) {
  'use strict';

  var G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, W = global.W;
  var K = global.Pages.kit;
  var P = G.P;

  /* The column on the board's right, beside a shape that stands on the left
     (the L of the area pages ends, with its lengths, near x = 515): its
     centre and its width, in figure units. A key-idea card, a question's
     title and its answers, and the plates of working are all centred on it
     and as wide as it, so they line up on both sides. */
  var COL_X = 755, COL_W = 420;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }
  function quiet(p) { if (p && p.catch) p.catch(function () {}); return p; }

  /* ---- frames ----------------------------------------------------------- */
  function frame(x, y, k) {
    var f = function (cx, cy) { return P(x + cx * k, y + cy * k); };
    f.x = x; f.y = y; f.k = k;
    return f;
  }

  /* The lesson's shape: a 5 x 9 rectangle with a 5 x 5 square joined on at
     its bottom right. Corners clockwise from the top-left, as the boundary
     is walked: A B C D E F. J is the foot of the vertical cut, H the start
     of the horizontal one. */
  function L(f) {
    var s = {
      A: f(0, 0), B: f(5, 0), C: f(5, 4), D: f(10, 4), E: f(10, 9), F: f(0, 9),
      J: f(5, 9), H: f(0, 4), f: f
    };
    s.pts = [s.A, s.B, s.C, s.D, s.E, s.F];
    s.lens = [5, 4, 5, 5, 10, 9];
    s.rect = [s.A, s.B, s.J, s.F];
    s.sq = [s.C, s.D, s.E, s.J];
    s.top = [s.A, s.B, s.C, s.H];
    s.bottom = [s.H, s.D, s.E, s.F];
    return s;
  }

  /* ---- a length on a side -------------------------------------------------------
     How every length in the lesson is shown: its words just outside the
     side they measure -- no dimension line, no arrowheads. While the voice
     names it, the side itself is lit: an orange line drawn along it. Once
     it has been named the light eases off and the words stay.
       o.text; o.out: 'up' | 'down' | 'left' | 'right', the side of the edge
     the words sit on (default 'up'); o.gap: how far out; o.at, o.anchor:
     the words set somewhere else; o.ask: a question mark, larger and
     orange; o.dashed: a gap across a shape (from its edge to a hole)
     rather than an edge of it -- a dashed line, drawn once and kept.
       Hands back { g, line, label, a, b, at, home, dashed, parts() }: a g
     and a label as Geo.measure's, so the spotlight lights it (and its side
     with it), partPulse breathes its .line, and the label beats take it. */
  var OUTS = { up: [0, -1, 'middle'], down: [0, 1, 'middle'], left: [-1, 0, 'end'], right: [1, 0, 'start'] };
  function side(host, a, b, o) {
    o = o || {};
    var out = OUTS[o.out] || OUTS.up;
    var level = out[0] === 0;                     /* the words above or below the side */
    var gap = o.gap != null ? o.gap : level ? 24 : 14;
    var g = G.el('g', { 'class': 'tg__len' + (o.dashed ? ' is-gap' : '') + (o.cls ? ' ' + o.cls : '') }, host);
    var ln = G.el('path', { 'class': 'tg__len-line', d: G.seg(a, b) }, g);
    var home = o.at || G.add(G.mid(a, b), P(out[0] * gap, out[1] * gap));
    /* a question mark is bigger: set a little further out, clear of the side */
    var at = o.ask && level && !o.at ? G.add(home, P(0, out[1] * 6)) : home;
    var m = { g: g, line: ln, label: null, a: a, b: b, home: home, at: at, dashed: !!o.dashed };
    if (o.text != null) {
      m.label = G.label(g, o.text, at, { cls: 'is-measure' + (o.ask ? ' is-ask' : ''), anchor: o.anchor || out[2] });
    }
    m.parts = function () { return [ln, m.label].filter(Boolean); };
    /* the middle of its words (a number flies from there), else of its side */
    m.centre = function () {
      if (!m.label) return G.mid(a, b);
      var r = m.label.getBBox();
      return P(r.x + r.width / 2, r.y + r.height / 2);
    };
    return m;
  }

  /* The sides lit now. A side's light is a class, eased by css, so the
     spotlight and a pulse can light it again the same way. */
  var litSides = [];
  function light(m, on) {
    m.g.classList.toggle('is-lit', on);
    litSides = litSides.filter(function (x) { return x !== m && x.g.isConnected; });
    if (on) litSides.push(m);
  }
  function sound(name, el) {
    if (global.Sound) global.Sound.cue(name, { el: el });
  }
  /* A length named, slowly enough to follow, one thing after another: its
     side is drawn along in orange from one end to the other (and left
     lit), the pencil heard along it; once the line is whole, a moment's
     pause; then a pop, and its number pops in beside it. A dashed gap is
     drawn dot by dot the same way. o.time: the draw, in seconds -- else
     the pen's own pace, so a long side takes a little longer than a short
     one, but never less than DRAW_MIN nor more than DRAW_MAX. */
  var PEN_PACE = 300;                  /* figure units a second */
  var DRAW_MIN = 0.8, DRAW_MAX = 1.3;  /* s */
  var POP_AFTER = 0.22;                /* s from the line drawn to the pop */
  function drawTime(a, b) {
    return Math.min(DRAW_MAX, Math.max(DRAW_MIN, G.dist(a, b) / PEN_PACE));
  }
  function sideIn(m, o) {
    o = o || {};
    var secs = M.fit(o.time || drawTime(m.a, m.b), POP_AFTER + 0.2);
    var still = M.reducedMotion();     /* drawn at once: the pop is the one sound */
    var tl = M.timeline({ revert: function () { B.undash([m.line]); } });
    tl.call(function () { light(m, true); }, null, 0);
    if (m.dashed) tl.add(B.drawDashed(m.line, secs, 'sine.inOut', still), 0);
    else {
      B.stroke(tl, m.line, 0, secs, 'sine.inOut');
      if (!still) B.pencil(tl, 0, secs, m.line);
    }
    if (m.label) tl.add(B.popIn([m.label]), M.gap(secs + POP_AFTER));
    return tl;
  }
  /* a pause, as Skip and reduced motion have it */
  function rest(secs) { return Flow.wait(M.dur(secs) * 1000); }
  /* The light off, the words kept: these lengths, or every one still lit. */
  function sideRest(list) {
    var those = list ? [].concat(list).filter(Boolean) : litSides.slice();
    those.forEach(function (m) { light(m, false); });
  }
  /* Lengths already written in, lit again (eased in by css): an asked side
     while its answer is chosen, a length named a second time. */
  function sideLight(list) {
    [].concat(list).filter(Boolean).forEach(function (m) { light(m, true); });
  }
  /* An asked length answered: the question mark becomes the length, set
     where every other length sits and popped in the way they were (its
     side is already lit). */
  function sideText(m, text) {
    var t = m.label;
    t.textContent = text;
    t.classList.remove('is-ask');
    t.setAttribute('x', G.round2(m.home.x));
    t.setAttribute('y', G.round2(m.home.y));
    t.at = m.at = m.home;
    return B.popIn([t]);
  }

  /* The lengths every lengths, perimeter and area page shows on the L:
     5 cm along the top, 4 cm down the step, 5 cm down the square's side,
     10 cm along the bottom, 9 cm up the left -- and with o.six, 5 cm along
     the square's top too, so every side of the boundary has its length.
     o.topText / o.stepText: those two asked (a question mark). Hands back
     { top, step, sqTop?, side, bottom, left, list (round the boundary),
     all(), show(each), put() }. */
  var SIDE_HOLD = 0.3;      /* s a side walked round stays lit once its number is in */
  function measuresL(host, s, o) {
    o = o || {};
    var cm = function (n) { return T('unitCm', { n: n }); };
    var m = {};
    m.top = side(host, s.A, s.B, { text: o.topText || cm(5), out: 'up', ask: !!o.topText });
    m.step = side(host, s.B, s.C, { text: o.stepText || cm(4), out: 'right', ask: !!o.stepText });
    if (o.six) m.sqTop = side(host, s.C, s.D, { text: cm(5), out: 'up' });
    m.side = side(host, s.D, s.E, { text: cm(5), out: 'right' });
    m.bottom = side(host, s.F, s.E, { text: cm(10), out: 'down' });
    m.left = side(host, s.A, s.F, { text: cm(9), out: 'left' });
    m.list = [m.top, m.step, m.sqTop, m.side, m.bottom, m.left].filter(Boolean);
    m.all = function () { return m.list.map(function (x) { return x.g; }); };
    /* every length in. With no `each`: one at a time round the boundary,
       each side drawn, then its number popped in, and left lit a moment
       (SIDE_HOLD) to be read before the next; with `each` (ms), the words
       alone, that far apart. */
    m.show = function (each) {
      if (each != null) return anim(B.labelsIn(m.list.map(function (x) { return x.label; }), each / 1000));
      return K.seq(m.list.map(function (x) {
        return function () {
          return anim(sideIn(x)).then(function () { return rest(SIDE_HOLD); })
            .then(function () { sideRest([x]); });
        };
      }));
    };
    m.put = function () { M.set(m.list.map(function (x) { return x.label; }), { opacity: 1 }); };
    return m;
  }

  /* ---- a zone -----------------------------------------------------------------
     A region of a shape picked out while the voice names it (the rectangle
     inside the L, a strip of a border): tinted, its outline dashed, made
     unseen. tone: 'blue' (the default), 'green' or 'orange'. zoneIn fades
     it up where it stands, zoneOut away; flashZones shows several in turn
     and takes them away together. */
  var ZONES = {
    blue: { tone: 'is-blue' },
    green: { tone: 'is-green', cls: 'is-green-edge' },
    orange: { tone: 'is-warm', cls: 'is-warm-edge' }
  };
  function zone(host, pts, tone) {
    var z = ZONES[tone] || ZONES.blue;
    return G.poly(host, pts, { tone: z.tone, cls: 'is-zone' + (z.cls ? ' ' + z.cls : '') });
  }
  function zoneIn(z, seconds) { return anim(B.fadePoly(z, seconds == null ? 0.3 : seconds)); }
  function zoneOut(z, seconds) {
    var list = [].concat(z).filter(Boolean).map(function (x) { return x.g || x; });
    return anim(B.fadeTo(list, 0, seconds == null ? 0.3 : seconds));
  }
  function flashZones(zs, hold) {
    var list = [].concat(zs).filter(Boolean);
    return K.seq(list.map(function (z, i) {
      return function () { return i ? Flow.wait(160).then(function () { return zoneIn(z); }) : zoneIn(z); };
    })).then(function () { return Flow.wait(hold == null ? 700 : hold); })
      .then(function () { return zoneOut(list); });
  }

  /* ---- a shape with a hole ------------------------------------------------ */
  function hollow(host, outer, inner, o) {
    o = o || {};
    var g = G.el('g', { 'class': 'tg' + (o.cls ? ' ' + o.cls : '') }, host);
    var s = {
      g: g, pts: outer, inner: inner,
      fill: G.el('path', { 'class': 'tg__fill is-hollow ' + (o.tone || 'is-ice'),
                           d: G.pathOf(outer) + ' ' + G.pathOf(inner) }, g),
      edge: G.el('path', { 'class': 'tg__edge', d: G.pathOf(outer) }, g),
      hole: G.el('path', { 'class': 'tg__edge', d: G.pathOf(inner) }, g)
    };
    s.centre = function () { return G.centroid(outer); };
    return s;
  }

  /* ---- an inside dimension ---------------------------------------------------
     A line with an arrowhead at each end (no extension ticks: it runs
     between two edges of the shape) and its words at o.at, o.anchor. The
     same parts as Geo.measure, so Beats.measureIn draws it. */
  function dim(host, a, b, o) {
    o = o || {};
    var g = G.el('g', { 'class': 'tg__measure' + (o.cls ? ' ' + o.cls : '') }, host);
    var ticks = G.el('path', { 'class': 'tg__measure-tick', d: 'M0 0' }, g);
    var ln = G.el('path', { 'class': 'tg__measure-line', d: G.seg(a, b) }, g);
    var heads = G.el('path', { 'class': 'tg__measure-head', d: G.headPath(a, b, 10) + ' ' + G.headPath(b, a, 10) }, g);
    var m = { g: g, ticks: ticks, line: ln, heads: heads, label: null, a: a, b: b };
    if (o.text) m.label = G.label(g, o.text, o.at || G.mid(a, b), { cls: 'is-measure' + (o.ask ? ' is-ask' : ''), anchor: o.anchor });
    m.parts = function () { return [ticks, ln, heads, m.label].filter(Boolean); };
    return m;
  }

  /* "5 x 9" over "= 45 cm2", centred at `at` in a part of a cut shape.
     o.one: on one line. Hands back the two words (or one). */
  function areaText(host, at, a, b, n, o) {
    o = o || {};
    var cls = 'is-area' + (o.small ? ' is-tiny' : '');
    if (o.one) {
      return [G.label(host, T('exprTimesEq', { a: a, b: b, n: n }), at, { cls: cls })];
    }
    var gap = o.small ? 11 : 14;
    return [
      G.label(host, T('exprTimes', { a: a, b: b }), P(at.x, at.y - gap), { cls: cls }),
      G.label(host, T('exprEqCm2', { n: n }), P(at.x, at.y + gap), { cls: cls + (o.plain ? '' : ' is-orange') })
    ];
  }

  /* ---- cards ------------------------------------------------------------------ */
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  /* A key's words with its *starred* word in orange. */
  function emph(text) {
    /* a number is never parted from its unit at a line break */
    return esc(text).replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/(\d) (?=cm)/g, '$1\u00a0');
  }
  function idea(x, y, key, o) {
    o = o || {};
    var el = K.piece('idea' + (o.wide ? ' idea--wide' : ''), x, y, { anchor: o.anchor, w: o.w });
    el.innerHTML = emph(T(key));
    return el;
  }

  /* The sum a perimeter is built in: "Perimeter = ?", then a term for each
     side as it is tapped, `perRow` to a row (a row that runs on ends in
     "+"), then "= 38 cm". add(n) lays the next term out unseen and hands it
     back, for a number to be flown into; show(term) reveals it. An area is
     worked out in the same card: o.head, o.op, o.unit (keys). */
  function sumCard(x, y, o) {
    o = o || {};
    var perRow = o.perRow || 6;
    var el = K.piece('sum', x, y, { anchor: 'topleft' });
    var head = K.h('div', 'sum__head', el);
    K.h('span', null, head).textContent = T(o.head || 'sumHead');
    var ask = K.h('span', 'sum__ask', head);
    ask.textContent = T('qMark');
    var rows = [], terms = [], total = null;
    function row() {
      var r = K.h('div', 'sum__row', el);
      rows.push(r);
      return r;
    }
    var api = { el: el, terms: terms };
    api.add = function (n) {
      if (ask.parentNode) ask.parentNode.removeChild(ask);
      var i = terms.length;
      if (i % perRow === 0) {
        if (i > 0) {
          var op0 = K.h('span', 'sum__op', rows[rows.length - 1]);
          op0.textContent = T(o.op || 'opPlus');
        }
        row();
      } else {
        var op = K.h('span', 'sum__op', rows[rows.length - 1]);
        op.textContent = T(o.op || 'opPlus');
      }
      var t = K.h('span', 'sum__term', rows[rows.length - 1]);
      t.textContent = String(n);
      M.set(t, { opacity: 0 });
      terms.push(t);
      return t;
    };
    api.show = function (t) {
      return anim(M.fromTo(t, { opacity: 0, scale: 1.5 }, { opacity: 1, scale: 1, duration: M.dur(0.3), ease: 'back.out(2)' }));
    };
    api.total = function (n) {
      if (total) return Promise.resolve();
      var r = row();
      var eq = K.h('span', 'sum__op', r);
      eq.textContent = T('opEquals');
      total = K.h('span', 'sum__total', r);
      total.textContent = T(o.unit || 'unitCm', { n: n });
      return anim(B.rowIn(r)).then(function () { return anim(beat([total], 2)); });
    };
    api.totalEl = function () { return total; };
    /* the card moved so that its middle is at cx: over the answers */
    api.centre = function (cx) {
      var layer = K.dom().layer;
      if (layer.clientWidth) K.place(el, cx - el.offsetWidth / layer.clientWidth * K.VB_W / 2, y, { anchor: 'topleft' });
    };
    return api;
  }

  /* Words in a card beating: a little bigger, and back -- crisp, with no
     glow round them (a glow read as a blur). */
  function beat(els, times) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'transform',
                          revert: function () { M.set(list, { clearProps: 'transform' }); } });
    if (list.length) tl.call(sound, ['sparkle', list[0]], 0);
    for (var i = 0; i < (times || 1); i++) {
      var t0 = i * 0.6;
      tl.to(list, { scale: 1.16, duration: M.dur(0.22), ease: 'power2.out' }, M.gap(t0))
        .to(list, { scale: 1, duration: M.dur(0.34), ease: M.POP }, M.gap(t0 + 0.22));
    }
    return tl;
  }

  /* ---- where things are ----------------------------------------------------- */
  function svg() { return K.dom().figure; }
  /* The group whose units a page's points are in: the figure itself, or a
     shape's own group (areaL) while that group is slid across the board,
     so a tap, a hand and a flown number still land on the shape wherever it
     stands. Its screen matrix carries the slide. */
  var space = null;
  function useSpace(el) { space = el || null; }
  function frameEl() { return space && space.isConnected ? space : svg(); }
  function clientOf(p) {
    var s = svg(), m = frameEl().getScreenCTM();
    var pt = s.createSVGPoint();
    pt.x = p.x; pt.y = p.y;
    var q = m ? pt.matrixTransform(m) : pt;
    return { x: q.x, y: q.y };
  }
  function figOf(ev) {
    var s = svg(), m = frameEl().getScreenCTM();
    if (!m) return null;
    var pt = s.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    var q = pt.matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  }
  /* figure units to pixels on screen, at the board's current size */
  function pxPerUnit() {
    var r = svg().getBoundingClientRect();
    return r.width / K.VB_W;
  }

  /* A number flown from a point on the figure (figure units) into `to` (an
     element laid out unseen), which is shown as it lands. o.pop: the pop
     heard as it springs up off the figure (a side's length, just drawn). */
  function fly(text, from, to, onLand, o) {
    var layer = K.dom().layer;
    var lr = layer.getBoundingClientRect();
    var a = clientOf(from);
    var e = K.h('div', 'flyer', layer);
    e.textContent = text;
    e.style.left = (a.x - lr.left) + 'px';
    e.style.top = (a.y - lr.top) + 'px';
    M.set(e, { xPercent: -50, yPercent: -50 });
    var tr = to.getBoundingClientRect();
    var dx = tr.left + tr.width / 2 - a.x, dy = tr.top + tr.height / 2 - a.y;
    var tl = M.timeline({ revert: function () { if (e.parentNode) e.parentNode.removeChild(e); } });
    tl.fromTo(e, { scale: 0.6, opacity: 0 }, { scale: 1.15, opacity: 1, duration: M.dur(0.18), ease: 'power2.out' });
    if (o && o.pop) tl.call(sound, ['pop-in', e], 0);
    tl.call(sound, ['whoosh', e]);                   /* the number on its way */
    tl.to(e, { x: dx, y: dy, scale: 1, duration: M.dur(0.55), ease: 'power2.inOut' });
    tl.call(function () {
      if (e.parentNode) e.parentNode.removeChild(e);
      if (onLand) onLand();
    });
    return tl;
  }

  /* The card brought in and its terms filled in, each number flown there
     from where it stands on the figure, `each` s apart.
     terms: [{ n, from() }]. */
  function sumIn(sum, terms, each) {
    var els = terms.map(function (t) { return sum.add(t.n); });
    sum.centre(COL_X);
    return Promise.all([anim(B.cardIn(sum.el))].concat(terms.map(function (t, i) {
      return rest(0.3 + i * (each == null ? 0.12 : each))
        .then(function () { return anim(fly(String(t.n), t.from(), els[i])); })
        .then(function () { return sum.show(els[i]); });
    })));
  }

  /* ======================================================================
   * What the voice explains, shown on the figure (LxD review)
   * ====================================================================== */
  /* A subtraction of lengths. The whole length is drawn along its side; each
     length taken away slides off its own side and is laid over the part of
     the whole it covers; what is left is carried across to the side it
     measures. o.whole: [p, q]; o.parts: [{ seg: [p, q] on the whole,
     from: { x, y } where it slides in from }]; o.rest: [p, q];
     o.to: { x, y } where the rest is carried. */
  function takeAway(host, o) {
    var g = G.el('g', { 'class': 'tg__taking' }, host);
    function bar(seg, cls) { return G.line(g, seg[0], seg[1], { cls: 'is-bar ' + cls }); }
    var whole = bar(o.whole, 'is-whole');
    var left = bar(o.rest, 'is-rest');
    var parts = o.parts.map(function (p) { return bar(p.seg, 'is-part'); });
    var api = { g: g };
    api.whole = function () { return anim(B.growLine(whole, 0.5, 'sine.inOut')); };
    api.part = function (i) {
      var b = parts[i], from = o.parts[i].from;
      M.set(b, { x: from.x || 0, y: from.y || 0 });
      var tl = M.timeline({ willChange: b, willChangeValue: 'transform, opacity' });
      tl.to(b, { opacity: 1, duration: M.dur(0.18), ease: 'power2.out' }, 0);
      tl.call(sound, ['slide', b], M.gap(0.18));
      tl.to(b, { x: 0, y: 0, duration: M.dur(0.5), ease: 'power2.inOut' }, M.gap(0.18));
      return anim(tl);
    };
    api.parts = function (gap) {
      var each = typeof gap === 'number' ? gap : 0.3;
      return Promise.all(parts.map(function (b, i) { return rest(i * each).then(function () { return api.part(i); }); }));
    };
    api.rest = function () {
      M.set(left, { opacity: 1 });
      var tl = M.timeline({ willChange: left, willChangeValue: 'transform' });
      tl.to([whole].concat(parts), { opacity: 0, duration: M.dur(0.3), ease: 'power2.in' }, 0);
      tl.call(sound, ['slide', left], M.gap(0.15));
      tl.to(left, { x: o.to.x || 0, y: o.to.y || 0, duration: M.dur(0.5), ease: 'power2.inOut' }, M.gap(0.15));
      return anim(tl);
    };
    api.away = function () {
      return anim(B.fadeTo([g], 0, 0.3)).then(function () { if (g.parentNode) g.parentNode.removeChild(g); });
    };
    return api;
  }

  /* An area as so many 1 cm squares: the part ruled into columns as the
     length along it is named, into rows as the length down it is. trace():
     its outline run round once, for an answer that was its perimeter.
     across, down: the two lengths (C.side); k: units to a centimetre. */
  function multiply(part, across, down, k) {
    var a = part.pts[0], c = part.pts[2];
    var g = null, bound = null;
    function rule(n, from, step) {
      if (!g || !g.isConnected) g = G.el('g', { 'class': 'tg__grid' }, part.g);
      var each = Math.min(0.06, 0.4 / n);
      var lines = [];
      for (var i = 1; i < n; i++) {
        var p = G.add(a, G.mul(step, i));
        lines.push(G.el('path', { 'class': 'tg__grid-line', d: G.seg(p, G.add(p, from)) }, g));
      }
      M.set(lines, { opacity: 1 });
      var tl = M.timeline({ revert: function () { B.undash(lines); } });
      lines.forEach(function (l, j) { B.stroke(tl, l, j * each, 0.3, 'power2.out'); });
      return anim(tl);
    }
    var api = {};
    api.els = function () { return [part, across, down]; };
    api.across = function () {
      return Promise.all([anim(B.partPulse([across.line], 1)), rule(Math.round((c.x - a.x) / k), P(0, c.y - a.y), P(k, 0))]);
    };
    api.down = function () {
      return Promise.all([anim(B.partPulse([down.line], 1)), rule(Math.round((c.y - a.y) / k), P(c.x - a.x, 0), P(0, k))]);
    };
    api.both = function () { return api.across().then(api.down); };
    api.trace = function () {
      bound = G.line(part.g, a, a, { cls: 'is-bound' });
      bound.setAttribute('d', G.pathOf(part.pts));
      return anim(B.growLine(bound, 1.1, 'sine.inOut'));
    };
    api.away = function () {
      var out = [g, bound].filter(Boolean);
      g = bound = null;
      return anim(B.fadeTo(out, 0, 0.3)).then(function () {
        out.forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
      });
    };
    return api;
  }

  /* The length of every side of an outline, side i from pts[i] to pts[i + 1],
     all laid out unseen. outs: where each one's words sit. name(i): one side
     drawn and its length popped in; first(list): those lengths alone, popped
     in one after another; others(): every length not yet shown, all at once,
     their sides lit. */
  function ring(host, pts, lens, outs) {
    var list = pts.map(function (p, i) {
      return side(host, p, pts[(i + 1) % pts.length], { text: T('unitCm', { n: lens[i] }), out: outs[i] });
    });
    var seen = [];
    function hidden(i) { if (seen[i]) return false; seen[i] = true; return true; }
    var api = { list: list };
    api.name = function (i) { hidden(i); return anim(sideIn(list[i])); };
    api.first = function (which, each) {
      return anim(B.popIn(which.filter(hidden).map(function (i) { return list[i].label; }), each == null ? 0.16 : each));
    };
    api.others = function (which) {
      var idx = (which || list.map(function (x, i) { return i; })).filter(hidden);
      return Promise.all(idx.map(function (i) { return anim(sideIn(list[i])); }));
    };
    return api;
  }

  /* ---- a perimeter asked outright, in three tries (LxD review) -----------------
     The answers are never struck out; they come back in another order.
       1st wrong  a hint (o.hint, a key; o.hintCues(api) its cues), and every
                  length written on the figure
       2nd wrong  the sum itself, 4 + 5 + 5 ..., over the answers: add it up
       3rd wrong  no more asking: the page shows the total
     o.shape, o.marks, o.ring: the figure, its lengths' group and C.ring;
     o.pts, o.lens; o.values, o.right (index), o.remind (a key).
       api.q: the question; api.board(): all of it, to light; api.work(y):
     the boundary traced and the sum filled in, once; api.total(). */
  var SUM_TOP = 36, SUM_MID = 110;
  function perimeter(host, o) {
    var api = { sum: null, bound: null };
    var n = o.lens.reduce(function (a, b) { return a + b; }, 0);
    api.board = function () { return [o.shape, o.marks, api.bound, api.sum && api.sum.el]; };
    api.work = function (y) {
      if (api.sum) return anim(B.partPulse([api.bound], 1));
      api.bound = G.line(host, o.pts[0], o.pts[0], { cls: 'is-bound' });
      api.bound.setAttribute('d', G.pathOf(o.pts));
      host.appendChild(o.marks);                    /* the lengths stay over the line */
      api.sum = sumCard(COL_X, y == null ? SUM_MID : y);
      return Promise.all([
        anim(B.growLine(api.bound, 1.6, 'sine.inOut')),
        o.ring.others(),
        sumIn(api.sum, o.lens.map(function (len, i) { return { n: len, from: o.ring.list[i].centre }; }))
      ]).then(function () { sideRest(); });
    };
    api.total = function () { return api.sum.total(n); };
    api.q = question({
      title: 'qPlus', unit: 'unitCm', values: o.values, right: o.right, remind: o.remind,
      steps: [
        function () {
          return K.sayWith(o.hint, 'no', o.hintCues(api)).then(function () { sideRest(); });
        },
        function () {
          return K.sayWith('tAddWrong', 'no', [
            ['Add these lengths', api.board, function () { return Promise.all([api.q.titleAway(), api.work(SUM_TOP)]); }]
          ]).then(function () { api.q.under(api.sum.el); });
        }
      ]
    });
    return api;
  }

  /* ---- geometry for taps ----------------------------------------------------- */
  function segDist(p, a, b) {
    var ab = G.sub(b, a), ap = G.sub(p, a);
    var L2 = ab.x * ab.x + ab.y * ab.y || 1;
    var t = Math.max(0, Math.min(1, (ap.x * ab.x + ap.y * ab.y) / L2));
    return G.dist(p, G.add(a, G.mul(ab, t)));
  }
  function inside(p, pts) {
    var c = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var a = pts[i], b = pts[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  }

  /* ======================================================================
   * Drag a piece onto its place
   * ======================================================================
     o.piece: the shape to drag (Geo.poly), inside o.mover, an outer group
     that is slid (never the shape itself); o.to: { x, y } the slide that
     sets it in place; o.ghost: the dashed place (Geo.poly). Let go within
     o.tol of the place, the piece snaps in; anywhere else it slides home
     and o.onWrong(tries) is said. A tap on the piece then a tap on the
     place does the same. The hand carries it there until it is touched. */
  function dragSnap(o) {
    var d = K.dom();
    var tol = o.tol || 48;
    var press = null, picked = false, live = true, busy = false, placed = false;
    var tries = 0, touched = false, stopHand = null;
    var hit = o.piece.fill;
    hit.classList.add('is-live');
    o.piece.g.classList.add('is-grab');
    hit.setAttribute('role', 'button');
    hit.setAttribute('aria-label', T('a11ySquare'));
    hit.style.touchAction = 'none';
    var ghostHit = o.ghost.fill;

    function moved() {
      touched = true;
      if (stopHand) { stopHand(); stopHand = null; }
    }
    function pos() { return { x: global.gsap.getProperty(o.mover, 'x') || 0, y: global.gsap.getProperty(o.mover, 'y') || 0 }; }
    function snap() {
      placed = true; live = false;
      o.piece.g.classList.remove('is-lifted', 'is-picked');
      quiet(anim(M.to(o.mover, { x: o.to.x, y: o.to.y, duration: M.dur(0.28), ease: 'back.out(1.6)', overwrite: 'auto' }))
        .then(function () { d.gate.dispatchEvent(new MouseEvent('click')); }));
    }
    function home() {
      busy = true;
      tries++;
      o.piece.g.classList.remove('is-lifted', 'is-picked');
      picked = false;
      B.sfx('wrong');
      var back = anim(M.to(o.mover, { x: 0, y: 0, duration: M.dur(0.45), ease: 'power3.out', overwrite: 'auto' }));
      var said = o.onWrong ? o.onWrong(tries) : null;
      quiet(Promise.all([back, said]).then(function () { busy = false; }, function () { busy = false; }));
    }
    function onDown(ev) {
      if (!live || busy || press) return;
      if (ev.cancelable) ev.preventDefault();
      moved();
      var q = figOf(ev);
      if (!q) return;
      var p0 = pos();
      press = { id: ev.pointerId, q0: q, p0: p0, far: false };
      try { hit.setPointerCapture(ev.pointerId); } catch (e) {}
      o.piece.g.classList.add('is-lifted');
    }
    function onMove(ev) {
      if (!press || ev.pointerId !== press.id) return;
      var q = figOf(ev);
      if (!q) return;
      var dx = q.x - press.q0.x, dy = q.y - press.q0.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) press.far = true;
      M.set(o.mover, { x: press.p0.x + dx, y: press.p0.y + dy });
    }
    function onUp(ev) {
      if (!press || ev.pointerId !== press.id) return;
      var p = press; press = null;
      o.piece.g.classList.remove('is-lifted');
      if (!p.far) {                       /* a tap: picked, to be put down with a tap on the place */
        picked = !picked;
        o.piece.g.classList.toggle('is-picked', picked);
        return;
      }
      var at = pos();
      if (G.dist(at, o.to) <= tol) snap();
      else home();
    }
    function onCancel(ev) {
      if (press && ev.pointerId === press.id) {
        press = null;
        o.piece.g.classList.remove('is-lifted');
        quiet(anim(M.to(o.mover, { x: 0, y: 0, duration: M.dur(0.3), ease: 'power2.out' })));
      }
    }
    function onGhost() {
      if (!live || busy || !picked) return;
      moved();
      snap();
    }
    hit.addEventListener('pointerdown', onDown);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    ghostHit.classList.add('is-live');
    ghostHit.addEventListener('click', onGhost);

    /* the hand carries the piece to its place, again and again, until it is touched */
    quiet(Flow.wait(o.nudgeAfter == null ? 700 : o.nudgeAfter).then(function () {
      if (!live || touched) return;
      var c = o.piece.centre();
      stopHand = W.handDrag(function () { return clientOf(c); },
                            function () { return clientOf(G.add(c, o.to)); },
                            56 * Math.max(0.8, pxPerUnit()));
    }));

    function off() {
      live = false;
      if (stopHand) { stopHand(); stopHand = null; }
      hit.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      ghostHit.removeEventListener('click', onGhost);
      hit.classList.remove('is-live');
      ghostHit.classList.remove('is-live');
      o.piece.g.classList.remove('is-grab', 'is-lifted', 'is-picked');
    }
    return Flow.once(d.gate, { auto: true }).then(function () {
      var auto = !placed;
      off();
      if (auto) M.set(o.mover, { x: o.to.x, y: o.to.y });
      return { tries: tries, auto: auto };
    }, function (err) { off(); throw err; });
  }

  /* ======================================================================
   * Tap the sides of a boundary, going round
   * ======================================================================
     o.group: where the marks go; o.pts: the outline, corner by corner, so
     side i runs from pts[i] to pts[i + 1]; o.lens: each side's length;
     o.sum: the card the lengths are added up in (sumCard); o.from(i): the
     point on the figure a side's length flies from.
       The sides are taken in order, round from side 0. A side tapped turns
     orange and its length flies into the sum; then o.onSide(i, count) is
     said. A side tapped out of turn flashes amber and o.onOrder(count) is
     said -- count 0 when no side is orange yet, so the line can say where
     to begin rather than where to go on; a tap inside the shape,
     o.onInside(). The hand taps the side that is
     next whenever nothing has happened for a while. */
  var SIDE_TOL = 24;
  /* A tapped side's orange line, drawn along it at the pen's pace (no
     pencil: the tap's own note is its sound). */
  function drawSide(line, a, b) {
    M.set(line, { opacity: 1 });
    var tl = M.timeline({ revert: function () { B.undash([line]); } });
    B.stroke(tl, line, 0, drawTime(a, b), 'sine.inOut');
    return tl;
  }
  function tapSides(o) {
    var d = K.dom();
    var pts = o.pts, n = pts.length;
    var done = [], next = 0, count = 0, live = true, busy = false;
    var tries = 0, stopHand = null, idle = 0;
    var lines = [];
    var hit = G.el('path', { 'class': 'tg__hit is-live', d: G.pathOf(pts) }, o.group);
    hit.setAttribute('role', 'button');
    hit.setAttribute('aria-label', T('a11ySides'));

    function a(i) { return pts[i]; }
    function b(i) { return pts[(i + 1) % n]; }
    function mid(i) { return G.mid(a(i), b(i)); }
    function handOff() { if (stopHand) { stopHand(); stopHand = null; } }
    /* the hand on the next side, after `ms` with nothing done */
    function arm(ms) {
      var mine = ++idle;
      quiet(Flow.wait(ms).then(function () {
        if (mine !== idle || !live || next >= n) return;
        handOff();
        var i = next;
        stopHand = W.handNudge(hit, function () { var c = clientOf(mid(i)); return { x: c.x, y: c.y, h: 64 * Math.max(0.8, pxPerUnit()) }; });
      }));
    }
    function nearest(q) {
      var best = -1, bestD = Infinity;
      for (var i = 0; i < n; i++) {
        var dd = segDist(q, a(i), b(i));
        if (dd < bestD) { bestD = dd; best = i; }
      }
      return bestD <= SIDE_TOL ? best : -1;
    }
    function accept(i) {
      done[i] = true;
      next++;
      count++;
      var line = G.line(o.group, a(i), b(i), { cls: 'is-bound' });
      lines[i] = line;
      /* a marimba note that climbs with each side counted */
      if (global.Sound) global.Sound.note(count, n, { el: line }); else B.sfx('click');
      /* the side drawn along at the pen's pace; once it is whole, a pop as
         its length springs up off the figure and flies into the sum. The
         next side can be tapped meanwhile: the sum lays its terms out in
         order as they are tapped */
      var term = o.sum.add(o.lens[i]);
      var drawn = anim(drawSide(line, a(i), b(i)));
      var flown = drawn.then(function () { return rest(POP_AFTER); })
        .then(function () { return anim(fly(String(o.lens[i]), o.from(i), term, null, { pop: true })); })
        .then(function () { return o.sum.show(term); });
      var last = next >= n;
      var n0 = count;
      quiet(Promise.all([drawn, flown]).then(function () {
        var said = o.onSide ? o.onSide(i, n0, line) : null;
        if (!last) arm(K.NUDGE_AFTER);
        return said;
      }).then(function () {
        if (last) d.gate.dispatchEvent(new MouseEvent('click'));
      }));
    }
    function outOfTurn(i) {
      tries++;
      busy = true;
      var flash = G.line(o.group, a(i), b(i), { cls: 'is-bound-wrong' });
      M.set(flash, { opacity: 1 });
      B.sfx('wrong');
      var gone = anim(B.fadeTo([flash], 0, 0.9)).then(function () { if (flash.parentNode) flash.parentNode.removeChild(flash); });
      var said = o.onOrder ? o.onOrder(count) : null;
      quiet(Promise.all([gone, said]).then(function () { busy = false; arm(600); }, function () { busy = false; }));
    }
    function inTheMiddle() {
      tries++;
      busy = true;
      B.sfx('wrong');
      var said = o.onInside ? o.onInside() : null;
      quiet(Promise.resolve(said).then(function () { busy = false; arm(600); }, function () { busy = false; }));
    }
    function onDown(ev) {
      if (!live || busy) return;
      if (ev.cancelable) ev.preventDefault();
      var q = figOf(ev);
      if (!q) return;
      handOff();
      idle++;
      K.ripple(ev, hit);
      var i = nearest(q);
      if (i >= 0) {
        if (done[i]) return;
        if (i === next) accept(i);
        else outOfTurn(i);
        return;
      }
      if (inside(q, pts)) inTheMiddle();
    }
    hit.addEventListener('pointerdown', onDown);
    arm(o.nudgeAfter == null ? 600 : o.nudgeAfter);

    function off() {
      live = false;
      idle++;
      handOff();
      hit.removeEventListener('pointerdown', onDown);
      if (hit.parentNode) hit.parentNode.removeChild(hit);
    }
    return Flow.once(d.gate, { auto: true }).then(function () {
      var auto = next < n;
      off();
      /* a dev-bar skip: every side left is put in for the learner */
      while (next < n) {
        var i = next++;
        var line = G.line(o.group, a(i), b(i), { cls: 'is-bound' });
        M.set(line, { opacity: 1 });
        lines[i] = line;
        M.set(o.sum.add(o.lens[i]), { opacity: 1 });
      }
      return { tries: tries, auto: auto, lines: lines };
    }, function (err) { off(); throw err; });
  }

  /* ======================================================================
   * Join two glowing points
   * ======================================================================
     Resolves once a line runs from one point to the other: dragged from
     one to the other, or one tapped then the other. A line let go anywhere
     else is taken back and o.onWrong(tries) is said. */
  var SNAP = 40;
  function joinPoints(g, a, b, o) {
    var d = K.dom();
    var draft = null, press = null, picked = null, live = true, busy = false, joined = false;
    var tries = 0, touched = false, stopHand = null;

    function dotAt(p) {
      if (!p) return null;
      if (G.dist(p, a.p) <= SNAP) return a;
      if (G.dist(p, b.p) <= SNAP) return b;
      return null;
    }
    function other(dt) { return dt === a ? b : a; }
    function drawDraft(from, to) {
      if (!draft) draft = G.line(g, from, to, { cls: 'is-draft' });
      draft.setAttribute('d', G.seg(from, to));
    }
    function dropDraft() {
      if (draft && draft.parentNode) draft.parentNode.removeChild(draft);
      draft = null;
    }
    function pick(dt) {
      picked = dt;
      a.g.classList.toggle('is-picked', dt === a);
      b.g.classList.toggle('is-picked', dt === b);
    }
    function moved() {
      touched = true;
      if (stopHand) { stopHand(); stopHand = null; }
    }
    function join(from) {
      joined = true;
      live = false;
      sound('snap', other(from).g);
      drawDraft(from.p, other(from).p);
      d.gate.dispatchEvent(new MouseEvent('click'));
    }
    function miss() {
      busy = true;
      tries++;
      pick(null);
      dropDraft();
      B.sfx('wrong');
      var said = o && o.onWrong ? o.onWrong(tries) : null;
      quiet(Promise.resolve(said).then(function () { busy = false; }, function () { busy = false; }));
    }
    function onDown(ev) {
      if (!live || busy || press) return;
      var dt = ev.currentTarget === a.hit ? a : b;
      if (ev.cancelable) ev.preventDefault();
      moved();
      sound('tick', dt.g);
      if (picked && picked !== dt) { join(picked); return; }
      press = { from: dt, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, far: false };
      try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (e) {}
    }
    function onMove(ev) {
      if (!press || ev.pointerId !== press.id) return;
      if (Math.abs(ev.clientX - press.x0) + Math.abs(ev.clientY - press.y0) > 6) press.far = true;
      if (!press.far) return;
      var q = figOf(ev);
      if (!q) return;
      /* a pencil under the finger, as fast as the line is drawn */
      if (global.Sound) global.Sound.drag(ev.clientX, ev.clientY, 'pencil');
      var near = dotAt(q);
      drawDraft(press.from.p, near && near !== press.from ? near.p : q);
    }
    function onUp(ev) {
      if (!press || ev.pointerId !== press.id) return;
      var p = press; press = null;
      if (global.Sound) global.Sound.dragEnd();
      if (!p.far) { pick(picked === p.from ? null : p.from); return; }
      var end = dotAt(figOf(ev));
      if (end && end !== p.from) { join(p.from); return; }
      if (end === p.from) { dropDraft(); return; }
      miss();
    }
    function onCancel(ev) {
      if (press && ev.pointerId === press.id) {
        press = null;
        if (global.Sound) global.Sound.dragEnd();
        dropDraft();
      }
    }

    [a, b].forEach(function (dt) {
      dt.hit.addEventListener('pointerdown', onDown);
      dt.hit.style.touchAction = 'none';
    });
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);

    quiet(Flow.wait(o && o.nudgeAfter != null ? o.nudgeAfter : 900).then(function () {
      if (live && !touched) {
        stopHand = W.handDrag(function () { return clientOf(a.p); }, function () { return clientOf(b.p); },
                              56 * Math.max(0.8, pxPerUnit()));
      }
    }));

    function off() {
      live = false;
      if (stopHand) { stopHand(); stopHand = null; }
      [a, b].forEach(function (dt) { dt.hit.removeEventListener('pointerdown', onDown); });
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      pick(null);
      dropDraft();
    }
    return Flow.once(d.gate, { auto: true }).then(function () {
      var auto = !joined;
      off();
      return { tries: tries, auto: auto };
    }, function (err) { off(); throw err; });
  }

  /* ======================================================================
   * Tap the named part
   * ======================================================================
     o.right, o.wrong: the two parts (Geo.poly). A tap on the right one
     resolves; on the other, o.onWrong(tries) is said. The hand taps the
     right one from the start until it is touched. */
  function tapPart(o) {
    var d = K.dom();
    var live = true, busy = false, tapped = false, early = false, tries = 0, stopHand = null;
    var parts = [o.right, o.wrong];
    function handOff() { if (stopHand) { stopHand(); stopHand = null; } }
    function done() {
      tapped = true;
      live = false;
      d.gate.dispatchEvent(new MouseEvent('click'));
    }
    function onTap(ev) {
      if (!live) return;
      var right = ev.currentTarget === o.right.fill;
      if (busy) {
        /* the right part, tapped while a wrong tap's reason is still being
           said: kept, and taken as soon as it has been */
        if (right && !early) { early = true; K.ripple(ev, ev.currentTarget); B.sfx('click'); }
        return;
      }
      handOff();
      K.ripple(ev, ev.currentTarget);
      if (right) { B.sfx('click'); done(); return; }
      tries++;
      busy = true;
      var shook = anim(B.markWrong(o.wrong.g, 0.2));
      var said = o.onWrong ? o.onWrong(tries) : null;
      quiet(Promise.all([shook, said]).then(function () {
        o.wrong.g.classList.remove('is-wrong');
        busy = false;
        if (early && live) done(); else nudge();
      }, function () { busy = false; }));
    }
    parts.forEach(function (s) {
      s.fill.classList.add('is-live');
      s.fill.style.cursor = 'pointer';
      s.fill.setAttribute('role', 'button');
      s.fill.setAttribute('aria-label', T('a11yPart'));
      s.fill.addEventListener('click', onTap);
    });
    function nudge() {
      return Flow.wait(o.nudgeAfter == null ? 700 : o.nudgeAfter).then(function () {
        if (!live || busy || stopHand) return;
        var c = o.right.centre();
        stopHand = W.handNudge(o.right.fill, function () { var q = clientOf(c); return { x: q.x, y: q.y, h: 64 * Math.max(0.8, pxPerUnit()) }; });
      });
    }
    quiet(nudge());
    function off() {
      live = false;
      handOff();
      parts.forEach(function (s) {
        s.fill.classList.remove('is-live');
        s.fill.style.cursor = '';
        s.fill.removeEventListener('click', onTap);
      });
    }
    return Flow.once(d.gate, { auto: true }).then(function () {
      var auto = !tapped;
      off();
      return { tries: tries, auto: auto };
    }, function (err) { off(); throw err; });
  }

  /* ======================================================================
   * The area pages' pieces
   * ====================================================================== */
  /* `text` written into el with each pick ({ s, cls }) found in turn and set
     in a span of its own (a number to fly into, a total to glow). Hands
     back the spans. */
  function markUp(el, text, picks) {
    var at = 0, out = [];
    el.textContent = '';
    picks.forEach(function (p) {
      var i = text.indexOf(p.s, at);
      if (i < 0) return;
      if (i > at) el.appendChild(document.createTextNode(text.slice(at, i)));
      var sp = K.h('span', p.cls || null, el);
      sp.textContent = p.s;
      out.push(sp);
      at = i + p.s.length;
    });
    if (at < text.length) el.appendChild(document.createTextNode(text.slice(at)));
    return out;
  }

  /* The L cut in two: 'v' (down from C to J) gives the rectangle and the
     square, 'h' (across from H to C) the top and bottom rectangles. The
     first part is blue, the second green with a green outline. */
  function cutParts(host, s, way) {
    var a = way === 'v' ? s.rect : s.top, b = way === 'v' ? s.sq : s.bottom;
    return [
      G.poly(host, a, { tone: 'is-blue' }),
      G.poly(host, b, { tone: 'is-green', cls: 'is-green-edge' })
    ];
  }

  /* "What is the area of this shape?" and its answers on the right, asked
     until right. o: title (key), values (numbers, in cm2 -- or in o.unit, a
     unit key such as 'unitCm' for a perimeter), right (index),
     wrongs { index: key }, remind (key), x, y, w; cues { key: function
     giving K.sayWith's cues }: a wrong answer's reason, acted out on the
     figure as it is said; after { key: fn }: what that left on the figure
     taken off once it has been. api.els(): the title and the answers, to
     light.
       steps [fn, fn], instead of wrongs: a question asked steps.length + 1
     times at most, whatever is pressed. The first wrong answer plays the
     first step, the second the next; nothing is struck out, and the answers
     come back reshuffled (pages.js askUntilRight). ask() then resolves
     { solved }. A step may take the title away (titleAway) and set the
     answers under a card (under), out of sight. */
  /* The title and the answers share one column (COL_X, COL_W unless o.x,
     o.w say otherwise): the title centred over it, the answers centred
     under it, each CHOICE_W wide (o.cw): an answer is a short number, so a
     button the column's full width would be mostly empty. The answers
     start just under the title, however many rows it takes. */
  var Q_GAP = 22;          /* figure units from the title's foot to the first answer */
  var CHOICE_W = 220;      /* figure units: an answer button's width */
  function question(o) {
    var x = o.x == null ? COL_X : o.x, y = o.y == null ? 96 : o.y;
    var w = o.w == null ? COL_W : o.w;
    var cw = Math.min(w, o.cw == null ? CHOICE_W : o.cw);
    var api = { buttons: [] };
    api.title = K.piece('opts-title', x, y, { anchor: 'top', w: w });
    api.title.textContent = T(o.title);
    api.els = function () {
      return [api.title, api.buttons.length ? api.buttons[0].parentNode : null].filter(Boolean);
    };
    api.show = function () {
      var labels = o.values.map(function (n) { return T(o.unit || 'unitCm2', { n: n }); });
      var layer = K.dom().layer;
      var tall = layer.clientHeight ? api.title.offsetHeight / layer.clientHeight * K.VB_H : 52 - Q_GAP;
      var t = anim(B.cardIn(api.title));
      return Promise.all([t, K.offerChoices(labels, { x: x - cw / 2, y: y + tall + Q_GAP, w: cw })])
        .then(function (r) { api.buttons = r[1]; });
    };
    api.titleAway = function () { return anim(B.fadeTo([api.title], 0, 0.3)); };
    api.under = function (el) {
      if (api.buttons.length) K.place(api.buttons[0].parentNode, x - cw / 2, bottomOf(el) + Q_GAP * 0.7, { anchor: 'topleft', w: cw });
    };
    function stepped() {
      return K.askUntilRight(api.buttons, o.right, {
        tries: o.steps.length + 1,
        onWrong: function (i, tries) {
          var step = o.steps[tries - 1];
          return step ? step().then(function () { K.unspot(); if (o.remind && tries === 1) K.remind(o.remind); }) : null;
        }
      });
    }
    api.ask = function () {
      if (o.steps) return stepped();
      return K.askUntilRight(api.buttons, o.right, {
        onWrong: function (i) {
          var key = o.wrongs[i];
          var cues = o.cues && o.cues[key] ? o.cues[key]() : null;
          var said = cues ? K.sayWith(key, 'no', cues) : K.say(key, 'no');
          /* the answers come back to life lit, with the board round them */
          return said.then(function () { return o.after && o.after[key] ? o.after[key]() : null; })
            .then(function () { K.unspot(); K.remind(o.remind); });
        }
      });
    };
    api.away = function () {
      var host = api.buttons.length ? api.buttons[0].parentNode : null;
      return anim(B.cardOut([api.title, host])).then(function () {
        [api.title, host].forEach(function (e) { if (e && e.parentNode) e.parentNode.removeChild(e); });
      });
    };
    return api;
  }

  /* The L for the area pages, in layers so a part never covers a length:
     base (the whole shape) < parts < cutG (the cut line) < words (the areas
     written in) < dots (the points to join) < marks (the lengths). The
     lengths are on top: a point's breathing glow would otherwise cover the
     words beside it -- "10 cm" sits just under the foot of the vertical cut,
     "9 cm" just beside the start of the horizontal one. The words take no
     taps, so a point under them still answers. */
  function areaL(host, f) {
    var s = { L: L(f) };
    ['base', 'parts', 'cutG', 'words', 'dots', 'marks'].forEach(function (k) { s[k] = G.el('g', null, host); });
    s.shape = G.poly(s.base, s.L.pts, { tone: 'is-ice' });
    s.m = measuresL(s.marks, s.L);
    s.show = function (quick) {
      if (quick) return Promise.all([anim(B.showPoly(s.shape, 0.45)), s.m.show(50)]);
      return K.seq([
        function () { return anim(B.drawPoly(s.shape, { time: 1.1 })); },
        function () { return s.m.show(); }
      ]);
    };
    /* the two glowing points of a cut */
    s.points = function (p, q) {
      var a = G.corner(s.dots, p, { hit: true }), b = G.corner(s.dots, q, { hit: true });
      return K.seq([
        function () { return anim(B.dotIn(a)); },
        function () { return anim(B.dotIn(b)); }
      ]).then(function () { B.dotCall(a); B.dotCall(b); return [a, b]; });
    };
    /* the cut: the line snaps in, the points go, each part takes its own
       colour and outline as the whole shape steps back */
    s.cut = function (dots, way) {
      var p = way === 'v' ? [s.L.C, s.L.J] : [s.L.H, s.L.C];
      s.cutLine = G.line(s.cutG, p[0], p[1], { cls: 'is-cut' });
      dots.forEach(function (d) { B.dotStill(d); });
      B.sfx('correct');
      sound('snip', s.cutLine);
      return Promise.all([anim(B.growLine(s.cutLine, 0.24, 'power3.out'))].concat(
        dots.map(function (d) { return anim(B.dotOut(d)); })));
    };
    /* Where the shape stands across the board, in figure units: s.mid
       puts it, with its lengths, in the middle of the board, for while
       nothing stands beside it (the points to join, the part to tap); 0 is
       its own place on the left, beside the column, for once a question or
       a card comes in on the right. s.place puts it there at once; s.slide
       glides it there (a transform on the whole group). */
    s.mid = K.VB_W / 2 - (f.x + 5 * f.k);
    s.place = function (x) { M.set(host, { x: x }); };
    s.slide = function (x) {
      var now = Number(global.gsap.getProperty(host, 'x')) || 0;
      if (Math.abs(now - x) < 0.5) return Promise.resolve();
      return anim(M.to(host, { x: x, duration: M.dur(0.6), ease: 'power2.inOut', overwrite: 'auto' }));
    };
    useSpace(host);
    s.split = function (way) {
      s.pp = cutParts(s.parts, s.L, way);
      return Promise.all([
        anim(B.fadePoly(s.pp[0], 0.5)),
        anim(B.fadePoly(s.pp[1], 0.5)),
        anim(B.fadeTo([s.base], 0, 0.5))
      ]);
    };
    return s;
  }

  /* One part asked about: a thick orange outline on it, the other faded
     back (never blurred). Hands back a function that puts both back. */
  function focusPart(on, off) {
    on.g.parentNode.appendChild(on.g);
    on.g.classList.add('is-hot');
    off.g.classList.add('is-away');
    quiet(anim(B.fadeTo([off.g], 0.4, 0.45)));
    return function () {
      on.g.classList.remove('is-hot');
      off.g.classList.remove('is-away');
      return anim(B.fadeTo([off.g], 1, 0.4));
    };
  }

  /* A point on the figure (figure units) as a point in the layer's units:
     where a DOM card's centre sits. */
  function bottomOf(el) {
    var r = el.getBoundingClientRect(), lr = K.dom().layer.getBoundingClientRect();
    return (r.bottom - lr.top) / lr.height * K.VB_H;
  }
  function centreOf(el) {
    var r = el.getBoundingClientRect(), lr = K.dom().layer.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - lr.left) / lr.width * K.VB_W, y: (r.top + r.height / 2 - lr.top) / lr.height * K.VB_H };
  }

  global.Comp = {
    frame: frame, L: L, measuresL: measuresL, hollow: hollow, dim: dim, areaText: areaText,
    side: side, sideIn: sideIn, sideRest: sideRest, sideLight: sideLight, sideText: sideText, beat: beat,
    zone: zone, zoneIn: zoneIn, zoneOut: zoneOut, flashZones: flashZones,
    takeAway: takeAway, multiply: multiply, ring: ring, perimeter: perimeter,
    emph: emph, idea: idea, sumCard: sumCard, sumIn: sumIn, fly: fly, clientOf: clientOf, figOf: figOf, useSpace: useSpace,
    dragSnap: dragSnap, tapSides: tapSides, joinPoints: joinPoints, tapPart: tapPart,
    markUp: markUp, cutParts: cutParts, question: question, focusPart: focusPart, centreOf: centreOf, bottomOf: bottomOf, areaL: areaL,
    COL_X: COL_X, COL_W: COL_W
  };
})(window);
