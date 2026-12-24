/* ==========================================================================
 * s2-lengths.js -- finding the missing lengths (storyboard slides 6-13)
 * The figure stands in the middle of the board. Its lengths come one at a
 * time, as the voice names them: the side lights up and its length is
 * written beside it (no dimension lines). An asked length is a question
 * mark that turns into a dropdown when its turn comes; once it has been
 * answered, the box goes and the length is written like the others.
 *   lengths L       6  the rectangle-and-square shape: 9, 10 and 5 cm, two
 *                      question marks
 *                   7  the missing width (10 - 5)
 *                   8  the missing length (9 - 5)
 *                   9  well done
 *   border          10 a square cut out of a 15 x 10 rectangle: 15, 10, the
 *                      3 cm and 2 cm gaps (dashed), the square's 6 cm
 *                   11 the missing length: the gap on the right (15 - 3 - 6)
 *                   12 the missing width: the gap at the bottom (10 - 2 - 6)
 *                   13 well done
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, W = global.W, C = global.Comp;
  var P = G.P;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }

  var g = null;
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
  /* The right answer, worked out on the figure (LxD review: what is
     explained is shown): the whole length, the known ones laid over it, and
     what is left carried to the asked side. As it lands the box goes and the
     length is written there the way every other one is -- once the box has
     gone, so the answer is never seen twice, the box's words over the
     written ones. take: C.takeAway. */
  function settle(d, m, n, take) {
    return K.seq([
      /* "Correct!" is under a second: whole and parts come in together */
      function () { return Promise.all([take.whole(), take.parts(0.12)]); },
      function () { return Promise.all([take.rest(), anim(B.cardOut([d.spot]))]); },
      function () {
        if (d.spot.parentNode) d.spot.parentNode.removeChild(d.spot);
        return Promise.all([anim(C.sideText(m, cm(n))), take.away()]);
      }
    ]);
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
     wrong option's key -> function giving [line key, cues, take]. */
  function reason(remindKey, reasons) {
    return function (key) {
      var r = reasons[key]();
      return K.sayWith(r[0], 'no', r[1]).then(function () { return r[2].away(); })
        .then(function () { K.unspot(); K.remind(remindKey); });
    };
  }

  /* ======================================================================
   * Slides 6-9 -- the rectangle and the square
   * ====================================================================== */
  function playL() {
    var s = {};
    var L = C.L(C.frame(320, 58, 36));           /* 360 x 324: the middle of the board */
    var k = L.f.k;
    /* 10 - 5: the square's width off the bottom; what is left, up to the top */
    function width() {
      return C.takeAway(g, { whole: [L.F, L.E], parts: [{ seg: [L.J, L.E], from: P(0, -5 * k) }],
                             rest: [L.F, L.J], to: P(0, -9 * k) });
    }
    /* 9 - 5: the square's height off the left side; what is left, to the step */
    function height() {
      return C.takeAway(g, { whole: [L.A, L.F], parts: [{ seg: [L.H, L.F], from: P(10 * k, 0) }],
                             rest: [L.A, L.H], to: P(5 * k, 0) });
    }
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
          ['9 cm', [s.shape, m.left], name(m.left)],
          ['10 cm', [s.shape, m.bottom], name(m.bottom)],
          ['the square', [s.shape, s.zSq], function () { C.sideRest(); return C.zoneIn(s.zSq); }, { ink: 'green' }],
          ['5 cm', [s.shape, m.side], function () {
            return Promise.all([C.zoneOut(s.zSq), name(m.side)()]);
          }],
          ["Let's find the missing lengths", [s.shape, m.top, m.step], function () {
            C.sideRest();
            return Promise.all([anim(C.sideIn(m.top)), anim(C.sideIn(m.step))])
              .then(function () { return anim(B.markPulse([m.top.label, m.step.label], 1)); });
          }]
        ]).then(function () { C.sideRest(); });
      },

      /* ---- 7: the width of the rectangle -------------------------------------- */
      function () {
        var m = s.m, d;
        function widthWhy() {
          var take = width();
          return ['m7Wrong10', [
            ['10 cm is the total width', [s.shape, m.bottom, d.spot, take], take.whole],
            ['the side length of the square', [s.shape, m.bottom, m.side, d.spot, take], function () { return take.part(0); }]
          ], take];
        }
        d = s.d1 = dropdownAt(m.top, 'centre', {
          options: opts([4, 5, 6]), right: 'o5', placeholder: T('qMark'), openOnAsk: true, openDelay: 200,
          /* either wrong width gets the same reason: the whole bottom, take
             away the square's side */
          onWrong: reason('m7Ask', {
            o4: function () { return widthWhy(); },
            o6: function () { return widthWhy(); }
          })
        }, { dy: -4 });
        return K.sayWith('m7Ask', null, [
          ['the correct width', [s.shape, m.top, d.spot], function () {
            C.sideLight(m.top);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d1.dd.ask(); }); },
      function () {
        var m = s.m, d = s.d1;
        K.burstAt(m.top.at.x, m.top.at.y);
        var take = width();
        return K.sayWith('m7Right', 'yes', [
          ['Correct', [s.shape, m.top, m.bottom, m.side, d.spot, take], function () { return settle(d, m.top, 5, take); }, { ink: 'green' }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 8: the part of the rectangle above the square ---------------------- */
      function () {
        var m = s.m, d;
        function heightWhy() {
          var take = height();
          return ['m8Wrong9', [
            ['9 cm is the total height', [s.shape, m.left, d.spot, take], take.whole],
            ['the height of the square', [s.shape, m.left, m.side, d.spot, take], function () { return take.part(0); }]
          ], take];
        }
        d = s.d2 = dropdownAt(m.step, 'left', {
          options: opts([4, 5, 6]), right: 'o4', placeholder: T('qMark'), openOnAsk: true, openDelay: 200,
          /* either wrong height gets the same reason: the whole height,
             take away the square's side */
          onWrong: reason('m8Ask', {
            o5: function () { return heightWhy(); },
            o6: function () { return heightWhy(); }
          })
        });
        return K.sayWith('m8Ask', null, [
          ['the correct length', [s.shape, m.step, d.spot], function () {
            C.sideLight(m.step);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d2.dd.ask(); }); },
      function () {
        var m = s.m, d = s.d2;
        K.burstAt(m.step.at.x + 60, m.step.at.y);
        var take = height();
        return K.sayWith('m8Right', 'yes', [
          ['Correct', [s.shape, m.step, m.left, m.side, d.spot, take], function () { return settle(d, m.step, 4, take); }, { ink: 'green' }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 9: well done -------------------------------------------------------- */
      function () {
        var m = s.m;
        K.celebrate();
        return K.sayWith('m9Done', 'yes', [
          /* both the lengths just found, lit together as they are named */
          ['the missing lengths', [s.shape, m.top, m.step], function () {
            C.sideRest();
            C.sideLight([m.top, m.step]);
            return lens([m.top, m.step]);
          }]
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
    /* 15 - 3 - 6 along the top; what is left, down to the gap on the right */
    function across() {
      var down = P(0, midY - O[0].y);
      return C.takeAway(g, { whole: [O[0], O[1]], rest: [f(9, 0), f(15, 0)], to: down,
                             parts: [{ seg: [f(0, 0), f(3, 0)], from: down }, { seg: [f(3, 0), f(9, 0)], from: P(0, 2 * f.k) }] });
    }
    /* 10 - 2 - 6 down the left side; what is left, over to the gap below */
    function down() {
      var over = P(midX - O[0].x, 0);
      return C.takeAway(g, { whole: [O[0], O[3]], rest: [f(0, 8), f(0, 10)], to: over,
                             parts: [{ seg: [f(0, 0), f(0, 2)], from: over }, { seg: [f(0, 2), f(0, 8)], from: P(3 * f.k, 0) }] });
    }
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
          ['6 cm', [s.hollow, s.m6], name(s.m6)],
          ['3 cm', [s.hollow, s.m3], name(s.m3)],
          ['2 cm', [s.hollow, s.m2], name(s.m2)],
          ["Let's find the missing lengths", [s.hollow, s.qR, s.qB], function () {
            C.sideRest();
            return Promise.all([anim(C.sideIn(s.qR)), anim(C.sideIn(s.qB))])
              .then(function () { return anim(B.markPulse([s.qR.label, s.qB.label], 1)); });
          }]
        ]).then(function () { C.sideRest(); });
      },

      /* ---- 11: the border on the right ---------------------------------------- */
      function () {
        var d;
        /* either wrong length gets the same reason: 3 and 6 taken off the 15
           as "Subtract carefully" is said */
        function why(key) {
          return function () {
            var take = across();
            return [key, [
              ['Not quite', [s.hollow, s.m15, d.spot, take], take.whole],
              ['Subtract carefully', [s.hollow, s.m15, s.m3, s.m6, d.spot, take], take.parts]
            ], take];
          };
        }
        d = s.d1 = dropdownAt(s.qR, 'centre', {
          options: opts([12, 6, 9]), right: 'o6', placeholder: T('qMark'), openOnAsk: true, openDelay: 200,
          onWrong: reason('m11Ask', {
            o12: why('m11Wrong12'),
            o9: why('m11Wrong9')
          })
        }, { dy: -2, cls: 'is-small' });
        return K.sayWith('m11Ask', null, [
          ['the missing length', [s.hollow, s.qR, d.spot], function () {
            C.sideLight(s.qR);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d1.dd.ask(); }); },
      function () {
        var d = s.d1;
        K.burstAt(s.qR.at.x, s.qR.at.y);
        var take = across();
        return K.sayWith('m11Right', 'yes', [
          ['Correct', [s.hollow, s.qR, s.m15, s.m3, s.m6, d.spot, take], function () { return settle(d, s.qR, 6, take); }, { ink: 'green' }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 12: the border at the bottom --------------------------------------- */
      function () {
        var d;
        function why(key) {
          return function () {
            var take = down();
            return [key, [
              ['Not quite', [s.hollow, s.m10, d.spot, take], take.whole],
              ['Subtract carefully', [s.hollow, s.m10, s.m2, s.m6, s.m6v, d.spot, take], take.parts]
            ], take];
          };
        }
        d = s.d2 = dropdownAt(s.qB, 'left', {
          options: opts([8, 4, 2]), right: 'o2', placeholder: T('qMark'), openOnAsk: true, openDelay: 200, up: true,
          onWrong: reason('m12Ask', {
            o8: why('m12Wrong8'),
            o4: why('m12Wrong4')
          })
        }, { cls: 'is-small' });
        return K.sayWith('m12Ask', null, [
          ['the missing width', [s.hollow, s.qB, d.spot], function () {
            C.sideLight(s.qB);
            return d.show();
          }]
        ]);
      },
      function () { return K.turn(function () { return s.d2.dd.ask(); }); },
      function () {
        var d = s.d2;
        K.burstAt(s.qB.at.x + 60, s.qB.at.y);
        var take = down();
        return K.sayWith('m12Right', 'yes', [
          ['Correct', [s.hollow, s.qB, s.m10, s.m2, s.m6v, d.spot, take], function () { return settle(d, s.qB, 2, take); }, { ink: 'green' }]
        ]).then(function () { C.sideRest(); });
      },
      function () { return K.handOver(); },

      /* ---- 13: well done -------------------------------------------------------- */
      function () {
        K.celebrate();
        return K.sayWith('m13Done', 'yes', [
          ['The width is 6 cm', [s.hollow, s.qR], function () { C.sideRest(); C.sideLight(s.qR); return lens(s.qR); }],
          ['other has 2 cm width', [s.hollow, s.qB], function () { C.sideRest(); C.sideLight(s.qB); return lens(s.qB); }]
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
