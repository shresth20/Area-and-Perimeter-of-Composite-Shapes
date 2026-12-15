/* ==========================================================================
 * s4-plus.js -- practice: the perimeter of a plus shape (storyboard 26-31)
 * The plus on the left, as big as the board allows; the sum on the right.
 * Only the two lengths the learner needs are written on it -- an arm's
 * width (4 cm) and its length (5 cm) -- each as it is named.
 *   26  the plus is drawn; an arm picked out, its two lengths one at a
 *       time; tap each side
 *   27-30  every three sides "4 cm, 5 cm, 5 cm."; after the twelfth the
 *          total, 56 cm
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
  var SUM_X = 560, SUM_Y = 70;

  function build(s) {
    var f = C.frame(FRAME[0], FRAME[1], FRAME[2]);
    var cm = function (n) { return T('unitCm', { n: n }); };
    s.pts = PLUS.map(function (c) { return f(c[0], c[1]); });
    s.shape = G.poly(g, s.pts, { tone: 'is-ice' });
    s.arm = C.zone(g, ARM.map(function (c) { return f(c[0], c[1]); }), 'blue');
    s.marks = G.el('g', null, g);
    s.wide = C.side(s.marks, s.pts[0], s.pts[1], { text: cm(4), out: 'up' });      /* the top arm's end */
    s.long = C.side(s.marks, s.pts[1], s.pts[2], { text: cm(5), out: 'right' });   /* its side */
    return s;
  }
  /* where side i's length flies from: its words, if it has them */
  function from(s, i) {
    if (i === 0) return s.wide.centre();
    if (i === 1) return s.long.centre();
    return G.mid(s.pts[i], s.pts[(i + 1) % s.pts.length]);
  }

  function play() {
    var s = {};
    return K.seq([
      K.wipeBoard,

      /* ---- 26: the plus and its two lengths, one at a time ------------------------- */
      function () {
        build(s);
        s.sum = C.sumCard(SUM_X, SUM_Y);
        return K.sayWith('q26Plus', null, [
          ['plus-shaped', [s.shape], function () { return anim(B.drawPoly(s.shape, { time: 1.5 })); }],
          ['Each arm', [s.shape, s.arm], function () { return C.zoneIn(s.arm); }],
          ['4 cm wide', [s.shape, s.arm, s.wide], function () { return anim(C.sideIn(s.wide)); }],
          ['extends 5 cm', [s.shape, s.arm, s.long], function () {
            C.sideRest();
            return anim(C.sideIn(s.long));
          }],
          ['Tap each boundary side', [s.shape, s.marks, s.sum.el], function () {
            C.sideRest();
            return Promise.all([
              C.zoneOut(s.arm),
              anim(B.cardIn(s.sum.el)),
              anim(B.partPulse([s.shape.edge], 2))
            ]);
          }]
        ]).then(function () { C.sideRest(); });
      },

      /* ---- 27-30: every side, three at a time, then the total ------------------------ */
      function () {
        return K.turn(function () {
          return C.tapSides({
            group: g, pts: s.pts, lens: LENS, sum: s.sum,
            from: function (i) { return from(s, i); },
            onSide: function (i, count) {
              if (count === LENS.length) {
                return K.sayWith('q30All', null, [
                  ['all 12 sides', [s.shape, s.marks, s.sum.el], function () { return anim(C.beat(s.sum.terms, 1)); }],
                  ['to get 56 cm', [s.shape, s.marks, s.sum.el], function () { return s.sum.total(56); }]
                ]);
              }
              if (count % 3 === 0) return K.say('q27Three');
              return null;
            },
            /* none tapped yet: there is no orange side to go on from */
            onOrder: function (n) { return K.say(n ? 'pOrder' : 'pFirst', 'no').then(function () { K.remind('q26Title'); }); },
            onInside: function () { return K.say('q26Inside', 'no').then(function () { K.remind('q26Title'); }); }
          });
        }).then(function (r) { s.lines = r.lines.filter(Boolean); });
      },
      function () { return s.sum.total(56); },
      function () { return K.handOver(); },

      /* ---- 31: the perimeter is 56 cm ------------------------------------------------ */
      function () {
        return K.sayWith('q31So', null, [
          ['56 cm', function () { return [s.shape, s.marks, s.sum.el].concat(s.lines); }, function () {
            return Promise.all([anim(B.partPulse(s.lines, 1)), anim(C.beat([s.sum.totalEl()], 1))]);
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
