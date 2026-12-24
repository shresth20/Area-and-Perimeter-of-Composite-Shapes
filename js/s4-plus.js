/* ==========================================================================
 * s4-plus.js -- practice: the perimeter of a plus shape (storyboard 26-31)
 * The plus on the left, as big as the board allows; the question, then the
 * sum, on the right. Only the two lengths the learner needs are written on
 * it at first -- an arm's width (4 cm) and its length (5 cm) -- each as it
 * is named.
 *   26  the plus is drawn; an arm picked out, its two lengths one at a
 *       time; what is its perimeter? 56 / 46 / 66 cm -- asked straight
 *       away, with no side to tap (LxD review)
 *       A wrong answer (LxD review; comp.js perimeter): the first brings a
 *       hint and all 12 lengths onto the figure, the second the sum
 *       4 + 5 + 5 ... to add up, the third the total. Nothing is struck
 *       out: the answers come back in another order each time.
 *   27-30  right: well earned confetti; the whole boundary is traced and
 *          every side's length flies into the sum, then = 56 cm. The voice
 *          names the total only, never the long sum (LxD review)
 *   31  the perimeter is 56 cm (said at once after a third wrong answer)
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, Flow = global.Flow, C = global.Comp;
  function anim(a) { return Flow.anim(a); }

  var g = null;
  /* corners in cm, clockwise from the top arm's top-left, and each side's
     length and where its words sit */
  var PLUS = [[5, 0], [9, 0], [9, 5], [14, 5], [14, 9], [9, 9], [9, 14], [5, 14], [5, 9], [0, 9], [0, 5], [5, 5]];
  var LENS = [4, 5, 5, 4, 5, 5, 4, 5, 5, 4, 5, 5];
  var OUTS = ['up', 'right', 'up', 'right', 'down', 'right', 'down', 'left', 'down', 'left', 'up', 'left'];
  var ENDS = [0, 3, 6, 9];          /* the four sides of 4 cm: the arms' ends */
  var ARM = [[5, 0], [9, 0], [9, 5], [5, 5]];
  var FRAME = [110, 45, 25];        /* 350 x 350: the board's full height */
  var MID = [7, 7];                 /* the plus's middle, in cm */

  function build(s) {
    var f = C.frame(FRAME[0], FRAME[1], FRAME[2]);
    s.f = f;
    s.pts = PLUS.map(function (c) { return f(c[0], c[1]); });
    s.shape = G.poly(g, s.pts, { tone: 'is-ice' });
    s.arm = C.zone(g, ARM.map(function (c) { return f(c[0], c[1]); }), 'blue');
    s.marks = G.el('g', null, g);
    s.ring = C.ring(s.marks, s.pts, LENS, OUTS);
    s.wide = s.ring.list[0];        /* the top arm's end */
    s.long = s.ring.list[1];        /* its side */
    s.p = C.perimeter(g, {
      shape: s.shape, marks: s.marks, ring: s.ring, pts: s.pts, lens: LENS,
      values: [56, 46, 66], right: 0, remind: 'q26Title', hint: 'q26Wrong',
      /* every length written in as it is counted: four of 4 cm, eight of 5 */
      hintCues: function () {
        return [
          ['Add all 12 sides', [s.shape, s.marks], function () { return rim(s); }],
          ['four sides are 4 cm', [s.shape, s.marks], function () {
            C.sideLight(s.wide);
            return s.ring.others(ENDS);
          }],
          ['eight are 5 cm', [s.shape, s.marks], function () {
            C.sideRest();
            C.sideLight(s.long);
            return s.ring.others();
          }]
        ];
      }
    });
    return s;
  }

  /* The plus's outline breathing once. */
  function rim(s) { return anim(B.partPulse([s.shape.edge], 1)); }

  function play() {
    var s = {};
    return K.seq([
      K.wipeBoard,

      /* ---- 26: the plus, its two lengths, and the question --------------------------- */
      function () {
        build(s);
        return K.sayWith('q26Plus', null, [
          ['Look at this', [s.shape], function () { return anim(B.drawPoly(s.shape, { time: 1.5 })); }],
          ['Each arm', [s.shape, s.arm], function () { return C.zoneIn(s.arm); }],
          ['4 cm wide', [s.shape, s.arm, s.wide], function () { return s.ring.name(0); }],
          ['extends 5 cm', [s.shape, s.arm, s.long], function () {
            C.sideRest();
            return s.ring.name(1);
          }],
          ['What is its perimeter', function () { return [s.shape, s.marks, s.p.q]; }, function () {
            C.sideRest();
            return Promise.all([C.zoneOut(s.arm), s.p.q.show()]);
          }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return s.p.q.ask().then(function (r) { s.solved = r.solved; }); },

      /* ---- 27-30: right -- well done, the boundary traced, the sum, the total -------- */
      function () {
        if (!s.solved) return s.p.q.away();
        var c = s.f(MID[0], MID[1]);
        K.burstAt(c.x, c.y);
        K.celebrate();
        return K.sayWith('q30Right', 'yes', [
          ['Correct', s.p.board, function () { return s.p.q.away(); }, { ink: 'green' }],
          ['Add the lengths', s.p.board, function () { return s.p.work(); }],
          ['to get 56 cm', s.p.board, function () { return s.p.total(); }]
        ]).then(function () { return K.handOver(); });
      },

      /* ---- 31: the perimeter is 56 cm ------------------------------------------------ */
      function () {
        return K.sayWith('q31So', null, [
          ['The perimeter', s.p.board, function () { return s.p.work(); }],
          ['56 cm', s.p.board, function () {
            return s.p.total().then(function () { return anim(C.beat([s.p.sum.totalEl()], 1)); });
          }]
        ]);
      },
      function () { return K.handOver(); }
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
