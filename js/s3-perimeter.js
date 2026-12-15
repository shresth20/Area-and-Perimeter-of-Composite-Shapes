/* ==========================================================================
 * s3-perimeter.js -- the boundary and the perimeter (storyboard slides 14-25)
 * The header says each idea; the board shows it. There are no cards that
 * repeat the header: the shape stands in the middle with its lengths.
 *   boundary      14  the shape is drawn, then its sides lit one at a time
 *                     round the boundary, each length written beside it
 *                 15-16  an orange line runs once round it: the perimeter
 *                 17  the join inside is not part of it
 *   perimeter     18  tap each side of the boundary, one by one (the shape
 *                     on the left, the sum on the right)
 *                 19-24  each side turns orange and its length flies from
 *                        beside it into the sum; then the total, 38 cm
 *                 25  the perimeter is 38 cm
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, Flow = global.Flow, C = global.Comp;
  function anim(a) { return Flow.anim(a); }

  var g = null;
  var K_CM = 36;                    /* units a cm: the L is 360 x 324 */
  var MIDDLE = [320, 58];           /* the L in the middle of the board */
  var LEFT = [150, 58];             /* the L on the left, the sum beside it */
  var SUM_X = 600, SUM_Y = 96;

  /* The shape and the length of every side of it, made unseen; the lengths
     in a group of their own, so they can be lit as one. */
  function build(s, at) {
    s.L = C.L(C.frame(at[0], at[1], K_CM));
    s.shape = G.poly(g, s.L.pts, { tone: 'is-ice' });
    s.marks = G.el('g', null, g);
    s.m = C.measuresL(s.marks, s.L, { six: true });
    return s;
  }
  /* The whole boundary as one orange path, starting at the top-left. */
  function boundary(s) {
    var p = G.line(g, s.L.A, s.L.A, { cls: 'is-bound' });
    p.setAttribute('d', G.pathOf(s.L.pts));
    return p;
  }

  /* ======================================================================
   * Slides 14-17 -- the boundary
   * ====================================================================== */
  function playBoundary() {
    var s = {};
    return K.seq([
      K.wipeBoard,

      /* ---- 14: look at the boundary: its sides one by one ---------------------- */
      function () {
        build(s, MIDDLE);
        return K.sayWith('p14Look', null, [
          ['Look at the boundary', [s.shape, s.marks], function () {
            return K.seq([
              function () { return anim(B.drawPoly(s.shape, { time: 1.1 })); },
              function () { return s.m.show(); }
            ]);
          }]
        ]);
      },

      /* ---- 15-16: the perimeter ------------------------------------------------ */
      function () {
        s.bound = boundary(s);
        return K.sayWith('p15Perimeter', null, [
          ['the total length', [s.shape, s.bound, s.marks], function () {
            return anim(B.growLine(s.bound, 2.2, 'sine.inOut'));
          }],
          ['the boundary of a shape', [s.shape, s.bound, s.marks], function () {
            return anim(B.partPulse([s.bound], 1));
          }]
        ]);
      },
      function () { return K.handOver(); },

      /* ---- 17: focus only on the boundary --------------------------------------- */
      function () {
        s.join = G.line(g, s.L.C, s.L.J, { cls: 'is-join' });
        return K.sayWith('p17Focus', null, [
          ['The line where the two shapes join', [s.shape, s.join], function () {
            return K.seq([
              function () { return anim(B.fadeIn([s.join], 0.35)); },
              function () { return anim(B.partPulse([s.join], 2)); }
            ]);
          }],
          ['not part of the perimeter', [s.shape, s.bound, s.marks], function () {
            return Promise.all([anim(B.fadeTo([s.join], 0, 0.6)), anim(B.partPulse([s.bound], 1))]);
          }]
        ]);
      },
      function () { return K.handOver(); }
    ]);
  }

  /* ======================================================================
   * Slides 18-25 -- tap each side, add them up
   * ====================================================================== */
  var SAID = ['p19Five', 'p20Four', 'p19Five', 'p19Five', 'p23Ten', 'p24All'];
  function playPerimeter() {
    var s = {};
    return K.seq([
      K.wipeBoard,
      function () {
        build(s, LEFT);
        return Promise.all([anim(B.showPoly(s.shape, 0.5)), s.m.show(60)]);
      },

      /* ---- 18: tap each side ---------------------------------------------------- */
      function () {
        s.sum = C.sumCard(SUM_X, SUM_Y);
        return K.sayWith('p18Tap', null, [
          ['find the perimeter', [s.shape, s.marks, s.sum.el], function () { return anim(B.cardIn(s.sum.el)); }],
          ['Tap each boundary side', [s.shape, s.marks, s.sum.el], function () { return anim(B.partPulse([s.shape.edge], 2)); }]
        ]);
      },

      /* ---- 19-24: every side, then the total ------------------------------------ */
      function () {
        return K.turn(function () {
          return C.tapSides({
            group: g, pts: s.L.pts, lens: s.L.lens, sum: s.sum,
            /* a side's length flies into the sum from where it is written */
            from: function (i) { return s.m.list[i].centre(); },
            onSide: function (i, count) {
              var key = SAID[count - 1];
              if (count === 6) {
                /* the sum read out: its terms breathe as "add the lengths"
                   is said, the total comes in on "= 38 cm" */
                return K.sayWith(key, null, [
                  ['add the lengths', [s.shape, s.marks, s.sum.el], function () { return anim(C.beat(s.sum.terms, 1)); }],
                  ['= 38 cm', [s.shape, s.marks, s.sum.el], function () { return s.sum.total(38); }]
                ]);
              }
              return K.say(key);
            },
            /* none tapped yet: there is no orange side to go on from */
            onOrder: function (n) { return K.say(n ? 'pOrder' : 'pFirst', 'no').then(function () { K.remind('p18Title'); }); },
            onInside: function () { return K.say('p18Inside', 'no').then(function () { K.remind('p18Title'); }); }
          });
        }).then(function (r) { s.lines = r.lines.filter(Boolean); });
      },
      function () { return s.sum.total(38); },
      function () { return K.handOver(); },

      /* ---- 25: the perimeter is 38 cm ----------------------------------------- */
      function () {
        return K.sayWith('p25So', null, [
          ['38 cm', function () { return [s.shape, s.marks, s.sum.el].concat(s.lines); }, function () {
            return Promise.all([anim(B.partPulse(s.lines, 1)), anim(C.beat([s.sum.totalEl()], 1))]);
          }]
        ]);
      },
      function () { K.celebrate(); return K.handOver(); }
    ]);
  }

  global.Pages.addSection({
    name: 'perimeter',
    scenes: [
      { name: 'the boundary', play: playBoundary },
      { name: 'perimeter', play: playPerimeter }
    ],
    build: function () { g = document.getElementById('figPer'); },
    parts: function () { return g ? [g] : []; },
    reset: function () { if (g) g.textContent = ''; }
  });
})(window);
