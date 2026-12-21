/* ==========================================================================
 * s4-plus.js -- practice: the perimeter of a plus shape (storyboard 26-31)
 * The plus on the left, as big as the board allows; the question, then the
 * sum, on the right. Only the two lengths the learner needs are written on
 * it -- an arm's width (4 cm) and its length (5 cm) -- each as it is named.
 *   26  the plus is drawn; an arm picked out, its two lengths one at a
 *       time; what is its perimeter? 56 / 46 / 66 cm -- asked straight
 *       away, with no side to tap (LxD review)
 *   27-30  right: the whole boundary is traced, and the sum fills in on the
 *          card -- every side's length, then = 56 cm. The voice names the
 *          total only, never the long sum (LxD review)
 *   31  the perimeter is 56 cm
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, Flow = global.Flow, C = global.Comp;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }

  var g = null;
  /* corners in cm, clockwise from the top arm's top-left */
  var PLUS = [[5, 0], [9, 0], [9, 5], [14, 5], [14, 9], [9, 9], [9, 14], [5, 14], [5, 9], [0, 9], [0, 5], [5, 5]];
  var LENS = [4, 5, 5, 4, 5, 5, 4, 5, 5, 4, 5, 5];
  var ARM = [[5, 0], [9, 0], [9, 5], [5, 5]];
  var FRAME = [110, 45, 25];        /* 350 x 350: the board's full height */
  var MID = [7, 7];                 /* the plus's middle, in cm */
  var SUM_X = 560, SUM_Y = 70;

  function build(s) {
    var f = C.frame(FRAME[0], FRAME[1], FRAME[2]);
    var cm = function (n) { return T('unitCm', { n: n }); };
    s.f = f;
    s.pts = PLUS.map(function (c) { return f(c[0], c[1]); });
    s.shape = G.poly(g, s.pts, { tone: 'is-ice' });
    s.arm = C.zone(g, ARM.map(function (c) { return f(c[0], c[1]); }), 'blue');
    s.marks = G.el('g', null, g);
    s.wide = C.side(s.marks, s.pts[0], s.pts[1], { text: cm(4), out: 'up' });      /* the top arm's end */
    s.long = C.side(s.marks, s.pts[1], s.pts[2], { text: cm(5), out: 'right' });   /* its side */
    return s;
  }

  /* ---- what a line lights ------------------------------------------------- */
  /* A question's title and answers (laid out as soon as it is shown). */
  function asked(q) {
    var b = K.choices();
    return q ? [q.title, b.length ? b[0].parentNode : null] : [];
  }
  /* The plus's outline breathing once. */
  function rim(s) { return anim(B.partPulse([s.shape.edge], 1)); }

  /* The whole boundary in orange, and the sum card with every side's
     length in order round the plus: both laid out unseen at once (so the
     line that names them can light them), then traced and filled in. */
  function answerOut(s) {
    s.bound = G.line(g, s.pts[0], s.pts[0], { cls: 'is-bound' });
    s.bound.setAttribute('d', G.pathOf(s.pts));
    s.sum = C.sumCard(SUM_X, SUM_Y);
    s.terms = LENS.map(function (n) { return s.sum.add(n); });
  }
  function answerIn(s) {
    return Promise.all([
      anim(B.growLine(s.bound, 1.4, 'sine.inOut')),
      anim(B.cardIn(s.sum.el)).then(function () { return anim(B.labelsIn(s.terms, 0.07)); })
    ]);
  }

  function play() {
    var s = {};
    return K.seq([
      K.wipeBoard,

      /* ---- 26: the plus, its two lengths, and the question --------------------------- */
      function () {
        build(s);
        s.q = C.question({
          title: 'qPlus', unit: 'unitCm', values: [56, 46, 66], right: 0,
          wrongs: { 1: 'q26Wrong', 2: 'q26Wrong' }, remind: 'q26Title',
          cues: {
            q26Wrong: function () {
              return [
                ['Add all 12 sides', [s.shape, s.marks], function () { return rim(s); }],
                ['four sides are 4 cm', [s.shape, s.wide], function () { return anim(B.markPulse([s.wide.label], 1)); }],
                ['eight are 5 cm', [s.shape, s.long], function () { return anim(B.markPulse([s.long.label], 1)); }]
              ];
            }
          }
        });
        return K.sayWith('q26Plus', null, [
          ['plus-shaped', [s.shape], function () { return anim(B.drawPoly(s.shape, { time: 1.5 })); }],
          ['Each arm', [s.shape, s.arm], function () { return C.zoneIn(s.arm); }],
          ['4 cm wide', [s.shape, s.arm, s.wide], function () { return anim(C.sideIn(s.wide)); }],
          ['extends 5 cm', [s.shape, s.arm, s.long], function () {
            C.sideRest();
            return anim(C.sideIn(s.long));
          }],
          ['What is its perimeter', function () { return [s.shape, s.marks].concat(asked(s.q)); }, function () {
            C.sideRest();
            return Promise.all([C.zoneOut(s.arm), s.q.show()]);
          }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return s.q.ask(); },

      /* ---- 27-30: right -- the boundary traced, the sum filled in, the total --------- */
      function () {
        var c = s.f(MID[0], MID[1]);
        K.burstAt(c.x, c.y);
        return K.sayWith('q30Right', 'yes', [
          ['all 12 sides', function () { return [s.shape, s.marks, s.bound, s.sum.el]; }, function () {
            answerOut(s);
            return s.q.away().then(function () { return answerIn(s); });
          }],
          ['to get 56 cm', function () { return [s.shape, s.marks, s.bound, s.sum.el]; }, function () { return s.sum.total(56); }]
        ]);
      },
      function () { return s.sum.total(56); },
      function () { return K.handOver(); },

      /* ---- 31: the perimeter is 56 cm ------------------------------------------------ */
      function () {
        return K.sayWith('q31So', null, [
          ['56 cm', function () { return [s.shape, s.marks, s.sum.el, s.bound]; }, function () {
            return Promise.all([anim(B.partPulse([s.bound], 1)), anim(C.beat([s.sum.totalEl()], 1))]);
          }]
        ]);
      },
      function () { K.celebrate(); return K.handOver(); }
    ]);
  }

  global.Pages.addSection({
    name: 'plus',
    scenes: [{ name: 'practice: plus shape', play: play }],
    build: function () { g = document.getElementById('figPlus'); },
    parts: function () { return g ? [g] : []; },
    reset: function () { if (g) g.textContent = ''; }
  });
})(window);
