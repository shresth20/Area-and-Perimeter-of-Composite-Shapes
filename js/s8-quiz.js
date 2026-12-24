/* ==========================================================================
 * s8-quiz.js -- four questions before the end (LxD review)
 * Two perimeters and two areas, turn about, each asked outright of a shape
 * not met before:
 *   1  perimeter  a T                                          44 cm
 *   2  area       three blocks side by side, like a podium     52 cm2
 *   3  perimeter  a U: the notch's sides count too             46 cm
 *   4  area       a frame: a rectangle cut out of a rectangle  72 cm2
 *
 * Each is asked up to three times, as the plus shape is (comp.js perimeter,
 * question steps). A wrong answer is never struck out; the answers come back
 * in another order:
 *   1st wrong  a hint, shown on the figure: every length of the outline, or
 *              how the shape is made of rectangles
 *   2nd wrong  the sum itself, over the answers, to be worked out
 *   3rd wrong  the page shows the total
 * A right answer is praised, then the sum is shown.
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, C = global.Comp;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }

  var g = null;

  /* What every question ends with. Right: praise, with a burst on the
     figure. Then, right or not, `soKey` says the answer as the working is
     shown (work) and the total comes in on `said` ("44 cm"). */
  function finish(s, o) {
    return K.seq([
      function () {
        if (!s.solved) return o.q.away();
        var c = s.shape.centre();
        K.burstAt(c.x, c.y);
        K.celebrate();
        return K.sayWith('w2Right', 'yes', [['Well done', o.board, function () { return o.q.away(); }]]);
      },
      function () {
        return K.sayWith(o.soKey, null, [
          [o.first, o.board, o.work],
          [o.said, o.board, o.total]
        ]);
      },
      function () { return K.handOver(); }
    ]);
  }

  /* ======================================================================
   * A perimeter
   * ======================================================================
     o.frame; o.cm: the corners in cm, clockwise; o.lens, o.outs: each side's
     length and where its words sit; o.given: the sides whose lengths are on
     the figure from the start -- the others can be worked out from them, and
     come in with the hint; o.values, o.right; o.soKey, o.said. */
  function perimeterPage(o) {
    return function () {
      var s = {};
      return K.seq([
        K.wipeBoard,
        function () {
          var f = C.frame(o.frame[0], o.frame[1], o.frame[2]);
          s.pts = o.cm.map(function (c) { return f(c[0], c[1]); });
          s.shape = G.poly(g, s.pts, { tone: 'is-ice' });
          s.marks = G.el('g', null, g);
          s.ring = C.ring(s.marks, s.pts, o.lens, o.outs);
          s.p = C.perimeter(g, {
            shape: s.shape, marks: s.marks, ring: s.ring, pts: s.pts, lens: o.lens,
            values: o.values, right: o.right, hint: 'tPerimWrong',
            hintCues: function (p) {
              return [['Add the lengths', p.board, function () { return s.ring.others(); }],
                      ['all the sides', p.board, function () { return anim(B.partPulse([s.shape.edge], 1)); }]];
            }
          });
          return K.sayWith('tPerimAsk', null, [
            ['What is', [s.shape], function () { return anim(B.drawPoly(s.shape, { time: 1 })); }],
            ['the perimeter', [s.shape, s.marks], function () { return s.ring.first(o.given); }],
            ['this composite shape', function () { return [s.shape, s.marks, s.p.q]; }, function () { return s.p.q.show(); }]
          ]);
        },
        function () { return s.p.q.ask().then(function (r) { s.solved = r.solved; }); },
        function () {
          return finish(s, { q: s.p.q, board: s.p.board, soKey: o.soKey, first: 'The perimeter', said: o.said,
                             work: function () { return s.p.work(); }, total: function () { return s.p.total(); } });
        }
      ]);
    };
  }

  /* ======================================================================
   * An area
   * ======================================================================
     Made of rectangles added together, or one taken from another.
     o.frame; o.values, o.right; o.n: the answer; o.op: 'opPlus' or
     'opMinus'; o.soKey, o.said.
     o.draw(s, f): the figure, unseen: s.shape, s.marks, s.lens (its lengths
     in the order they come in); hands back a function that shows the shape.
     o.parts(s, f): the rectangles worked with, each { poly, a, b, n,
     at, one, small } (one, small: C.areaText).
     o.hint, o.hintCues(s, api): the first hint; o.sum, o.sumSaid: the
     second, and its words the sum comes in on.
     o.cut(s): how the shape is seen as those rectangles, for a page that
     never needed the hint; o.end(s): shown with the total. */
  var SUM_TOP = 60, SUM_MID = 140;
  function areaPage(o) {
    return function () {
      var s = {}, api = {};
      api.board = function () { return [s.shape, s.marks, s.seen, s.words, s.sum && s.sum.el]; };
      /* the shape as its rectangles, once */
      api.cut = function () {
        if (s.cutDone) return Promise.resolve();
        s.cutDone = true;
        return o.cut(s);
      };
      /* each rectangle's area written in it, then flown into the sum, once */
      api.work = function (y) {
        /* already worked out: the rectangles' outlines pulse, not the words in
           them -- two rows that grow run into each other */
        if (s.sum) return anim(B.partPulse(s.parts.map(function (p) { return p.poly.edge; }), 1));
        s.sum = C.sumCard(C.COL_X, y == null ? SUM_MID : y, { head: 'sumHeadArea', op: o.op, unit: 'unitCm2' });
        var words = [];
        s.parts.forEach(function (p) {
          p.words = C.areaText(s.words, p.at, p.a, p.b, p.n, { one: p.one, small: p.small, plain: true });
          p.words.forEach(function (w) { words.push(w); });
        });
        return api.cut().then(function () {
          return Promise.all([
            anim(B.labelsIn(words, 0.12)),
            C.sumIn(s.sum, s.parts.map(function (p) { return { n: p.n, from: function () { return p.at; } }; }), 0.25)
          ]);
        });
      };
      return K.seq([
        K.wipeBoard,
        function () {
          var f = C.frame(o.frame[0], o.frame[1], o.frame[2]);
          var shown = o.draw(s, f);
          s.parts = o.parts(s, f);
          s.words = G.el('g', null, g);
          s.q = C.question({
            title: 'qShape', values: o.values, right: o.right,
            steps: [
              function () { return K.sayWith(o.hint, 'no', o.hintCues(s, api)); },
              function () {
                return K.sayWith(o.sum, 'no', [
                  [o.sumSaid, api.board, function () { return Promise.all([s.q.titleAway(), api.work(SUM_TOP)]); }]
                ]).then(function () { s.q.under(s.sum.el); });
              }
            ]
          });
          return K.sayWith('a38Ask', null, [
            ['What is', [s.shape], shown],
            ['the area', [s.shape, s.marks], function () {
              return anim(B.popIn(s.lens.map(function (m) { return m.label; }), 0.1));
            }],
            ['the composite shape', function () { return [s.shape, s.marks, s.q]; }, function () { return s.q.show(); }]
          ]);
        },
        function () { return s.q.ask().then(function (r) { s.solved = r.solved; }); },
        function () {
          return finish(s, { q: s.q, board: api.board, soKey: o.soKey, first: 'The area', said: o.said,
                             work: function () { return api.work(); },
                             total: function () { return Promise.all([s.sum.total(o.n), o.end ? o.end(s) : null]); } });
        }
      ]);
    };
  }

  function cm(n) { return T('unitCm', { n: n }); }
  function rect(f, x, y, w, h) { return [f(x, y), f(x + w, y), f(x + w, y + h), f(x, y + h)]; }
  /* A dashed length across a shape, its line kept once it is in. */
  function gap(s, a, b, o) {
    var m = C.side(s.marks, a, b, { text: o.text, out: o.out, dashed: true, at: o.at, anchor: o.anchor });
    s.gaps = (s.gaps || []).concat(m.line);
    return m;
  }

  /* ---- 2: a podium: three blocks side by side ------------------------------ */
  var BLOCKS = [{ x: 0, y: 2, w: 4, h: 4 }, { x: 4, y: 0, w: 4, h: 6 }, { x: 8, y: 3, w: 4, h: 3 }];
  var TONES = [['is-blue', ''], ['is-green', 'is-green-edge'], ['is-warm', 'is-warm-edge']];
  var podium = {
    frame: [110, 115, 34], values: [40, 52, 72], right: 1, n: 52, op: 'opPlus',
    hint: 't2Wrong', sum: 't2AddWrong', sumSaid: 'Add the three areas', soKey: 't2So', said: '52 cm²',
    draw: function (s, f) {
      s.shape = G.poly(g, [f(0, 2), f(4, 2), f(4, 0), f(8, 0), f(8, 3), f(12, 3), f(12, 6), f(0, 6)], { tone: 'is-ice' });
      s.seen = G.el('g', null, g);
      s.marks = G.el('g', null, g);
      s.lens = [
        C.side(s.marks, f(0, 2), f(0, 6), { text: cm(4), out: 'left' }),
        C.side(s.marks, f(0, 2), f(4, 2), { text: cm(4), out: 'up' }),
        C.side(s.marks, f(4, 0), f(8, 0), { text: cm(4), out: 'up' }),
        /* the middle block's height runs down inside it */
        gap(s, f(4.5, 0), f(4.5, 6), { text: cm(6), at: f(4.8, 1.2), anchor: 'start' }),
        C.side(s.marks, f(8, 3), f(12, 3), { text: cm(4), out: 'up' }),
        C.side(s.marks, f(12, 3), f(12, 6), { text: cm(3), out: 'right' })
      ];
      return function () {
        return Promise.all([anim(B.drawPoly(s.shape, { time: 1 })), anim(B.drawDashed(s.gaps[0], 0.8))]);
      };
    },
    parts: function (s, f) {
      return BLOCKS.map(function (b, i) {
        return { poly: G.poly(s.seen, rect(f, b.x, b.y, b.w, b.h), { tone: TONES[i][0], cls: TONES[i][1] }),
                 a: b.w, b: b.h, n: b.w * b.h, at: f(b.x + (i === 1 ? 2.2 : 2), i === 1 ? 4 : b.y + b.h / 2), small: true };
      });
    },
    hintCues: function (s, api) {
      return [['Cut the shape', api.board, function () { return cutLines(s); }],
              ['three rectangles', api.board, api.cut]];
    },
    cut: function (s) {
      return cutLines(s).then(function () {
        return Promise.all(s.parts.map(function (p, i) {
          return Flow.wait(M.gap(i * 0.2) * 1000).then(function () { return anim(B.fadePoly(p.poly, 0.35)); });
        }));
      });
    }
  };
  /* The two cuts down the podium, once. */
  function cutLines(s) {
    if (s.cuts) return Promise.resolve();
    var a = s.parts[0].poly.pts, c = s.parts[2].poly.pts;
    s.cuts = [G.line(s.seen, a[1], a[2], { cls: 'is-cut' }), G.line(s.seen, c[0], c[3], { cls: 'is-cut' })];
    B.sfx('snip');
    return Promise.all(s.cuts.map(function (l) { return anim(B.growLine(l, 0.35, 'power3.out')); }));
  }

  /* ---- 4: a frame: a rectangle cut out of a rectangle ----------------------- */
  var frame = {
    frame: [110, 85, 32], values: [96, 120, 72], right: 2, n: 72, op: 'opMinus',
    hint: 't4Wrong', sum: 't4SubWrong', sumSaid: 'Subtract these areas', soKey: 't4So', said: '72 cm²',
    draw: function (s, f) {
      var O = rect(f, 0, 0, 12, 8), I = rect(f, 3, 2, 6, 4);
      s.white = G.poly(g, I, { tone: 'is-white' });
      s.shape = C.hollow(g, O, I, { tone: 'is-ice' });
      s.seen = G.el('g', null, g);
      s.marks = G.el('g', null, g);
      s.lens = [
        C.side(s.marks, O[0], O[1], { text: cm(12), out: 'up' }),
        C.side(s.marks, O[0], O[3], { text: cm(8), out: 'left' }),
        C.side(s.marks, I[0], I[1], { text: cm(6), out: 'down' }),
        C.side(s.marks, I[0], I[3], { text: cm(4), out: 'right' })
      ];
      return function () {
        M.set([s.white.fill], { opacity: 1 });
        return Promise.all([
          anim(B.fadeIn([s.shape.fill], 0.5)),
          anim(B.growLine(s.shape.edge, 0.9, 'sine.inOut')), anim(B.growLine(s.shape.hole, 0.9, 'sine.inOut'))
        ]);
      };
    },
    parts: function (s, f) {
      return [
        { poly: G.poly(s.seen, rect(f, 0, 0, 12, 8), { tone: 'is-blue' }), a: 12, b: 8, n: 96, at: f(6, 1), one: true },
        { poly: G.poly(s.seen, rect(f, 3, 2, 6, 4), { tone: 'is-warm', cls: 'is-warm-edge' }), a: 6, b: 4, n: 24, at: f(6, 5.1), one: true, small: true }
      ];
    },
    hintCues: function (s, api) {
      /* the small rectangle back in its hole, then the large one behind it */
      return [['the small rectangle', api.board, function () { return anim(B.fadePoly(s.parts[1].poly, 0.45)); }],
              ['the large rectangle', api.board, function () {
                s.cutDone = true;
                return anim(B.fadePoly(s.parts[0].poly, 0.45));
              }]];
    },
    cut: function (s) {
      return anim(B.fadePoly(s.parts[0].poly, 0.4)).then(function () { return anim(B.fadePoly(s.parts[1].poly, 0.4)); });
    },
    /* the small rectangle taken out again: what is left is the answer */
    end: function (s) {
      return Promise.all([anim(B.fadeTo([s.parts[1].poly.g, s.parts[0].poly.g].concat(s.parts[1].words), 0, 0.6)),
                          anim(B.partPulse([s.shape.edge, s.shape.hole], 1))]);
    }
  };

  global.Pages.addSection({
    name: 'quiz',
    scenes: [
      { name: 'question 1: perimeter', play: perimeterPage({
        frame: [92, 80, 28],
        cm: [[0, 0], [12, 0], [12, 4], [8, 4], [8, 10], [4, 10], [4, 4], [0, 4]],
        lens: [12, 4, 4, 6, 4, 6, 4, 4],
        outs: ['up', 'right', 'down', 'right', 'down', 'left', 'down', 'left'],
        given: [0, 1, 2, 3, 4],
        values: [36, 44, 40], right: 1, soKey: 't1So', said: '44 cm'
      }) },
      { name: 'question 2: area', play: areaPage(podium) },
      { name: 'question 3: perimeter', play: perimeterPage({
        frame: [115, 76, 36],
        cm: [[0, 0], [3, 0], [3, 5], [7, 5], [7, 0], [10, 0], [10, 8], [0, 8]],
        lens: [3, 5, 4, 5, 3, 8, 10, 8],
        outs: ['up', 'right', 'up', 'left', 'up', 'right', 'down', 'left'],
        given: [0, 1, 2, 6, 7],
        values: [46, 36, 41], right: 0, soKey: 't3So', said: '46 cm'
      }) },
      { name: 'question 4: area', play: areaPage(frame) }
    ],
    build: function () { g = document.getElementById('figQuiz'); },
    parts: function () { return g ? [g] : []; },
    reset: function () { if (g) g.textContent = ''; }
  });
})(window);
