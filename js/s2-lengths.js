/* ==========================================================================
 * s2-lengths.js -- finding the missing lengths (storyboard slides 6-13)
 * The figure stands in the middle of the board. Its lengths come one at a
 * time, as the voice names them: the side lights up and its length is
 * written beside it (no dimension lines). An asked length is a question
 * mark that turns into a dropdown when its turn comes; once it has been
 * answered, the box goes and the length is written like the others.
 *   lengths L       6  the rectangle-and-square shape: 9, 10 and 5 cm, two
 *                      question marks
 *                   7  the rectangle's width (10 - 5)
 *                   8  the part of the rectangle above the square (9 - 5)
 *                   9  well done
 *   border          10 a square cut out of a 15 x 10 rectangle: 15, 10, the
 *                      3 cm and 2 cm gaps (dashed), the square's 6 cm
 *                   11 the border on the right (15 - 3 - 6)
 *                   12 the border at the bottom (10 - 2 - 6)
 *                   13 well done
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, W = global.W, C = global.Comp;
  var P = G.P;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }

  var g = null;
  var MINUS = '−';
  var SETTLE = 1500;     /* ms a right answer stays in its box before it is written on the figure */

  function cm(n) { return T('unitCm', { n: n }); }
  function opts(list) {
    return list.map(function (n) { return { key: 'o' + n, text: cm(n) }; });
  }
  /* A question mark on the figure turned into a dropdown in its place:
     anchored at the mark's own point. The mark goes first, then the box
     comes: the box sits a little off the mark, so the two crossing would
     show two question marks, one through the other. */
  function dropdownAt(m, anchor, o, put) {
    put = put || {};
    var spot = K.piece('dd-spot' + (put.cls ? ' ' + put.cls : ''), m.at.x, m.at.y + (put.dy || 0), { anchor: anchor });
    var dd = W.dropdown(spot, o);
    M.set(spot, { opacity: 0 });
    return {
      dd: dd, spot: spot,
      show: function () {
        return anim(B.fadeTo([m.label], 0, 0.25)).then(function () { return anim(B.cardIn(spot)); });
      }
    };
  }
  /* The right answer, a moment in its box; then the box goes and the
     length is written on the figure the way every other one is -- once the
     box has gone, so the answer is never seen twice, the box's words over
     the written ones. */
  function settle(d, m, n) {
    return Flow.wait(SETTLE).then(function () {
      return anim(B.cardOut([d.spot])).then(function () {
        if (d.spot.parentNode) d.spot.parentNode.removeChild(d.spot);
        return anim(C.sideText(m, cm(n)));
      });
    });
  }
  /* A length named: the one named before it let go, its side lit and its
     words written in. */
  function name(m) {
    return function () {
      C.sideRest();
      return anim(C.sideIn(m));
    };
  }
  /* Lengths breathing once as they are named again (a reason, a sum). */
  function lens(ms) {
    return anim(B.partPulse([].concat(ms).map(function (m) { return m.line; }), 1));
  }
  /* A wrong answer's reason, acted out on the figure as it is said; then
     the board back and the question on the header again. reasons: a
     wrong option's key -> function giving [line key, cues]. */
  function reason(remindKey, reasons) {
    return function (key) {
      var r = reasons[key]();
      return K.sayWith(r[0], 'no', r[1]).then(function () { K.unspot(); K.remind(remindKey); });
    };
  }

  /* ======================================================================
   * Slides 6-9 -- the rectangle and the square
   * ====================================================================== */
  function playL() {
    var s = {};
    var L = C.L(C.frame(320, 58, 36));           /* 360 x 324: the middle of the board */
    return K.seq([
      K.wipeBoard,

      /* ---- 6: the shape, its lengths one by one, two question marks ------------ */
      function () {
        s.shape = G.poly(g, L.pts, { tone: 'is-ice' });
        s.zRect = C.zone(g, L.rect, 'blue');
        s.zSq = C.zone(g, L.sq, 'green');
        var m = s.m = C.measuresL(g, L, { topText: T('qMark'), stepText: T('qMark') });
        return K.sayWith('m6Find', null, [
          ['This composite shape', [s.shape], function () { return anim(B.drawPoly(s.shape, { time: 1.1 })); }],
          ['a rectangle', [s.shape, s.zRect], function () { return C.zoneIn(s.zRect); }, { ink: 'blue' }],
          ['a square', [s.shape, s.zRect, s.zSq], function () { return C.zoneIn(s.zSq); }, { ink: 'green' }],
          ['9 cm', [s.shape, m.left], function () {
            return Promise.all([C.zoneOut([s.zRect, s.zSq]), name(m.left)()]);
          }],
          ['10 cm', [s.shape, m.bottom], name(m.bottom)],
          ['5 cm', [s.shape, m.side], name(m.side)],
          ['the missing lengths', [s.shape, m.top, m.step], function () {
            C.sideRest();
            return Promise.all([anim(C.sideIn(m.top)), anim(C.sideIn(m.step))])
              .then(function () { return anim(B.markPulse([m.top.label, m.step.label], 2)); });
          }]
        ]).then(function () { C.sideRest(); });
      },

      /* ---- 7: the width of the rectangle -------------------------------------- */
      function () {
        var m = s.m, d;
        d = s.d1 = dropdownAt(m.top, 'centre', {
          options: opts([10, 5, 15]), right: 'o5', placeholder: T('qMark'), openOnAsk: true, openDelay: 200,
          onWrong: reason('m7Ask', {
            o10: function () {
              return ['m7Wrong10', [
                ['10 cm is the whole bottom', [s.shape, m.bottom, d.spot], function () { return lens(m.bottom); }],
                ["the square's 5 cm", [s.shape, m.side, d.spot], function () { return lens(m.side); }]
              ]];
            },
            o15: function () {
              return ['m7Wrong15', [
                ['10 ' + MINUS + ' 5', [s.shape, m.bottom, m.side, d.spot], function () { return lens([m.bottom, m.side]); }]
              ]];
            }
          })
        }, { dy: -4 });
        return K.sayWith('m7Ask', null, [
          ['the width of the rectangle', [s.shape, m.top, d.spot], function () {
            C.sideLight(m.top);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d1.dd.ask(); }); },
      function () {
        var m = s.m, d = s.d1;
        K.burstAt(m.top.at.x, m.top.at.y);
        return K.sayWith('m7Right', 'yes', [
          ['Correct', [s.shape, m.top, d.spot], function () { return settle(d, m.top, 5); }, { ink: 'green' }],
          ['10 ' + MINUS + ' 5 = 5 cm', [s.shape, m.top, m.bottom, m.side], function () { return lens([m.bottom, m.side]); }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 8: the part of the rectangle above the square ---------------------- */
      function () {
        var m = s.m, d;
        d = s.d2 = dropdownAt(m.step, 'left', {
          options: opts([9, 14, 4]), right: 'o4', placeholder: T('qMark'), openOnAsk: true, openDelay: 200,
          onWrong: reason('m8Ask', {
            o9: function () {
              return ['m8Wrong9', [
                ['9 cm is the whole height', [s.shape, m.left, d.spot], function () { return lens(m.left); }],
                ["the square's 5 cm", [s.shape, m.side, d.spot], function () { return lens(m.side); }]
              ]];
            },
            o14: function () {
              return ['m8Wrong14', [
                ['9 ' + MINUS + ' 5', [s.shape, m.left, m.side, d.spot], function () { return lens([m.left, m.side]); }]
              ]];
            }
          })
        });
        return K.sayWith('m8Ask', null, [
          ['above the square', [s.shape, m.step, d.spot], function () {
            C.sideLight(m.step);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d2.dd.ask(); }); },
      function () {
        var m = s.m, d = s.d2;
        K.burstAt(m.step.at.x + 60, m.step.at.y);
        return K.sayWith('m8Right', 'yes', [
          ['Correct', [s.shape, m.step, d.spot], function () { return settle(d, m.step, 4); }, { ink: 'green' }],
          ['9 ' + MINUS + ' 5 = 4 cm', [s.shape, m.step, m.left, m.side], function () { return lens([m.left, m.side]); }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 9: well done -------------------------------------------------------- */
      function () {
        var m = s.m;
        K.celebrate();
        return K.sayWith('m9Done', 'yes', [
          ['5 cm wide', [s.shape, m.top], function () { C.sideRest(); C.sideLight(m.top); return lens(m.top); }],
          ['4 cm tall', [s.shape, m.step], function () { C.sideRest(); C.sideLight(m.step); return lens(m.step); }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); }
    ]);
  }

  /* ======================================================================
   * Slides 10-13 -- the border round a cut-out square
   * ====================================================================== */
  function playBorder() {
    var s = {};
    var f = C.frame(245, 50, 34);                /* 510 x 340: the middle of the board */
    var O = [f(0, 0), f(15, 0), f(15, 10), f(0, 10)];
    var I = [f(3, 2), f(9, 2), f(9, 8), f(3, 8)];
    /* where the gaps are measured across the border: off the middle, so a
       gap's dots never run on from the 10 cm or 15 cm written there */
    var midY = f(0, 6.5).y, midX = f(4.5, 0).x;
    return K.seq([
      K.wipeBoard,

      /* ---- 10: the rectangle, the square cut out, the lengths one by one ------- */
      function () {
        s.big = G.poly(g, O, { tone: 'is-ice' });
        s.white = G.poly(g, I, { tone: 'is-white' });
        s.hollow = C.hollow(g, O, I, { tone: 'is-ice' });
        s.piece = G.poly(g, I, { tone: 'is-ice', cls: 'is-dashed' });
        /* its lengths: the outside's two sides, the two gaps from the edge to
           the hole (dashed), the square's side -- and the two gaps asked */
        s.m15 = C.side(g, O[0], O[1], { text: cm(15), out: 'up' });
        s.m10 = C.side(g, O[0], O[3], { text: cm(10), out: 'left' });
        s.m3 = C.side(g, P(O[0].x, midY), P(I[0].x, midY), { text: cm(3), out: 'up', dashed: true, gap: 20 });
        s.m2 = C.side(g, P(midX, O[0].y), P(midX, I[0].y), { text: cm(2), out: 'right', dashed: true });
        s.m6 = C.side(g, I[0], I[1], { text: cm(6), out: 'down' });
        s.m6v = C.side(g, I[0], I[3]);              /* the square's side going down: lit, never labelled */
        s.qR = C.side(g, P(I[1].x, midY), P(O[1].x, midY), { text: T('qMark'), out: 'up', ask: true, dashed: true, gap: 20 });
        s.qB = C.side(g, P(midX, I[2].y), P(midX, O[2].y), { text: T('qMark'), out: 'right', ask: true, dashed: true });
        var hollow = function () { return [s.hollow, s.big, s.piece]; };
        return K.sayWith('m10Find', null, [
          ['A square is cut out', hollow, function () {
            return K.seq([
              function () { return anim(B.drawPoly(s.big, { time: 1.1 })); },
              function () { M.set(s.piece.fill, { opacity: 1 }); return anim(B.drawDashed(s.piece.edge, 0.8)); },
              function () {
                M.set([s.white.fill, s.hollow.fill, s.hollow.edge, s.hollow.hole], { opacity: 1 });
                M.set([s.big.fill, s.big.edge], { opacity: 0 });
                return anim(B.fadeTo([s.piece.g], 0, 0.6));
              }
            ]);
          }],
          ['15 cm', [s.hollow, s.m15], name(s.m15)],
          ['10 cm', [s.hollow, s.m10], name(s.m10)],
          ['3 cm', [s.hollow, s.m3], name(s.m3)],
          ['2 cm', [s.hollow, s.m2], name(s.m2)],
          ['6 cm', [s.hollow, s.m6], name(s.m6)],
          ['the missing lengths', [s.hollow, s.qR, s.qB], function () {
            C.sideRest();
            return Promise.all([anim(C.sideIn(s.qR)), anim(C.sideIn(s.qB))])
              .then(function () { return anim(B.markPulse([s.qR.label, s.qB.label], 2)); });
          }]
        ]).then(function () { C.sideRest(); });
      },

      /* ---- 11: the border on the right ---------------------------------------- */
      function () {
        var d;
        var sum = '15 ' + MINUS + ' 3 ' + MINUS + ' 6';
        d = s.d1 = dropdownAt(s.qR, 'centre', {
          options: opts([12, 6, 9]), right: 'o6', placeholder: T('qMark'), openOnAsk: true, openDelay: 200,
          onWrong: reason('m11Ask', {
            o12: function () {
              return ['m11Wrong12', [
                ["the square's 6 cm", [s.hollow, s.m6, d.spot], function () { return lens(s.m6); }],
                [sum, [s.hollow, s.m15, s.m3, s.m6, d.spot], function () { return lens([s.m15, s.m3, s.m6]); }]
              ]];
            },
            o9: function () {
              return ['m11Wrong9', [
                ['the left border', [s.hollow, s.m3, d.spot], function () { return lens(s.m3); }],
                [sum, [s.hollow, s.m15, s.m3, s.m6, d.spot], function () { return lens([s.m15, s.m3, s.m6]); }]
              ]];
            }
          })
        }, { dy: -2, cls: 'is-small' });
        return K.sayWith('m11Ask', null, [
          ['the border on the right', [s.hollow, s.qR, d.spot], function () {
            C.sideLight(s.qR);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d1.dd.ask(); }); },
      function () {
        var d = s.d1;
        K.burstAt(s.qR.at.x, s.qR.at.y);
        return K.sayWith('m11Right', 'yes', [
          ['Correct', [s.hollow, s.qR, d.spot], function () { return settle(d, s.qR, 6); }, { ink: 'green' }],
          ['15 ' + MINUS + ' 3 ' + MINUS + ' 6 = 6 cm', [s.hollow, s.qR, s.m15, s.m3, s.m6],
            function () { return lens([s.m15, s.m3, s.m6]); }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 12: the border at the bottom --------------------------------------- */
      function () {
        var d;
        var sum = '10 ' + MINUS + ' 2 ' + MINUS + ' 6';
        d = s.d2 = dropdownAt(s.qB, 'left', {
          options: opts([8, 4, 2]), right: 'o2', placeholder: T('qMark'), openOnAsk: true, openDelay: 200, up: true,
          onWrong: reason('m12Ask', {
            o8: function () {
              return ['m12Wrong8', [
                ["the square's 6 cm", [s.hollow, s.m6, s.m6v, d.spot], function () { return lens(s.m6v); }],
                [sum, [s.hollow, s.m10, s.m2, s.m6, s.m6v, d.spot], function () { return lens([s.m10, s.m2, s.m6v]); }]
              ]];
            },
            o4: function () {
              return ['m12Wrong4', [
                ['the top border', [s.hollow, s.m2, d.spot], function () { return lens(s.m2); }],
                [sum, [s.hollow, s.m10, s.m2, s.m6, s.m6v, d.spot], function () { return lens([s.m10, s.m2, s.m6v]); }]
              ]];
            }
          })
        }, { cls: 'is-small' });
        return K.sayWith('m12Ask', null, [
          ['the border at the bottom', [s.hollow, s.qB, d.spot], function () {
            C.sideLight(s.qB);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d2.dd.ask(); }); },
      function () {
        var d = s.d2;
        K.burstAt(s.qB.at.x + 60, s.qB.at.y);
        return K.sayWith('m12Right', 'yes', [
          ['Correct', [s.hollow, s.qB, d.spot], function () { return settle(d, s.qB, 2); }, { ink: 'green' }],
          ['10 ' + MINUS + ' 2 ' + MINUS + ' 6 = 2 cm', [s.hollow, s.qB, s.m10, s.m2, s.m6, s.m6v],
            function () { return lens([s.m10, s.m2, s.m6v]); }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 13: well done -------------------------------------------------------- */
      function () {
        K.celebrate();
        return K.sayWith('m13Done', 'yes', [
          ['6 cm wide on the right', [s.hollow, s.qR], function () { C.sideRest(); C.sideLight(s.qR); return lens(s.qR); }],
          ['2 cm at the bottom', [s.hollow, s.qB], function () { C.sideRest(); C.sideLight(s.qB); return lens(s.qB); }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); }
    ]);
  }

  global.Pages.addSection({
    name: 'lengths',
    scenes: [
      { name: 'missing lengths', play: playL },
      { name: 'border lengths', play: playBorder }
    ],
    build: function () { g = document.getElementById('figLen'); },
    parts: function () { return g ? [g] : []; },
    reset: function () { if (g) g.textContent = ''; }
  });
})(window);
