/* ==========================================================================
 * s7-summary.js -- both cuts side by side (storyboard 47), and the end
 *   summary  the vertically cut shape slides in on the left, the
 *            horizontally cut one on the right; each sum card below its
 *            shape; "=" between them; both totals beat; the bottom line
 *   end      only Swifty and Play again: the board is cleared, Swifty glides
 *            from his corner to the middle of the panel (js/swifty.js
 *            finale), celebrates and says well done in his tablet over
 *            him, and Play again comes in under his feet. No recap of the
 *            shape or its numbers.
 *
 * The summary's lines are said with their cues (K.sayWith): what a line
 * names comes in, or is lit, as it is heard, and the rest of the board
 * steps back. The end has nothing on the board to name.
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, C = global.Comp;
  var P = G.P;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }

  var gSum = null;
  var K_SUM = 20;                      /* units to a centimetre in the summary */
  var LEFT_X = 270, RIGHT_X = 730;     /* the two shapes' centres */
  /* down the stage, in figure units: each name, its shape's top (the shape
     is 180 tall), its sum card's middle (and the "=" between the cards),
     and the bottom line. A clear gap under each name, and under each shape
     before its card. */
  var CAP_Y = 28, TOP_Y = 80, PLATE_Y = 322, BOTTOM_Y = 398;

  /* One cut shape in a group of its own (slid in whole), its parts and the
     working of each part's area written in. */
  function cutShape(host, cx, way) {
    var outer = G.el('g', null, host);
    var f = C.frame(cx - 5 * K_SUM, TOP_Y, K_SUM);
    var L = C.L(f);
    var pp = C.cutParts(outer, L, way);
    var words;
    if (way === 'v') {
      words = C.areaText(outer, pp[0].centre(), 5, 9, 45, { small: true })
        .concat(C.areaText(outer, pp[1].centre(), 5, 5, 25, { small: true }));
    } else {
      words = C.areaText(outer, pp[0].centre(), 5, 4, 20, { small: true })
        .concat(C.areaText(outer, pp[1].centre(), 10, 5, 50, { small: true, one: true }));
    }
    pp.forEach(function (p) { B.putPoly(p); });
    M.set(words, { opacity: 1 });
    M.set(outer, { opacity: 0 });
    return { g: outer, pp: pp, words: words, L: L };
  }
  function slideIn(shape, from) {
    var tl = M.timeline({ willChange: shape.g, willChangeValue: 'transform, opacity' });
    tl.fromTo(shape.g, { x: from, opacity: 0 }, { x: 0, opacity: 1, duration: M.dur(0.7), ease: 'power3.out' });
    tl.call(B.pop, null, 0);
    return tl;
  }
  function sumPlate(x, y, a, b, n) {
    var el = K.piece('plate plate--centre', x, y);
    var r = K.h('div', 'plate__row', el);
    var hot = C.markUp(r, T('exprSumEq', { a: a, b: b, n: n }), [{ s: T('unitCm2', { n: n }), cls: 'hot' }]);
    return { el: el, total: hot[0] };
  }

  /* ======================================================================
   * Slide 47 -- both cuts, side by side
   * ====================================================================== */
  function playSummary() {
    var s = {};
    return K.seq([
      K.wipeBoard,
      function () {
        s.v = cutShape(gSum, LEFT_X, 'v');
        s.h = cutShape(gSum, RIGHT_X, 'h');
        s.capV = K.piece('caption', LEFT_X, CAP_Y);
        s.capV.textContent = T('lblCutV');
        s.capH = K.piece('caption', RIGHT_X, CAP_Y);
        s.capH.textContent = T('lblCutH');
        s.pv = sumPlate(LEFT_X, PLATE_Y, 45, 25, 70);
        s.ph = sumPlate(RIGHT_X, PLATE_Y, 20, 50, 70);
        s.eq = K.piece('equals', 500, PLATE_Y);
        s.eq.textContent = T('opEquals');
        s.bottom = K.piece('caption caption--big', 500, BOTTOM_Y);
        s.bottom.textContent = T('s47Bottom');

        /* the two shapes slide in as "both cuts" is said; each cut's sum
           comes in, lit with its shape, as that cut is named */
        var inV = null, inH = null;
        function parts() { return s.v.pp.concat(s.h.pp).map(function (p) { return p.edge; }); }
        return K.sayWith('s47Both', null, [
          ['both methods', function () { return [s.v, s.h, s.capV, s.capH]; }, function () {
            return Promise.all([
              anim(slideIn(s.v, -70)).then(function () { return anim(B.cardIn(s.capV)); }),
              Flow.wait(250).then(function () { return anim(slideIn(s.h, 70)); }).then(function () { return anim(B.cardIn(s.capH)); })
            ]);
          }],
          ['The vertical cut', function () { return [s.v, s.capV, s.pv.el]; }, function () {
            inV = anim(B.cardIn(s.pv.el));
            return inV;
          }],
          ['The horizontal cut', function () { return [s.h, s.capH, s.ph.el]; }, function () {
            inH = anim(B.cardIn(s.ph.el));
            return inH;
          }],
          ['Both equal 70', function () { return [s.pv.el, s.ph.el, s.eq]; }, function () {
            return Promise.all([inV, inH]).then(function () {
              return anim(B.cardIn(s.eq, { ease: 'back.out(2)' }));
            }).then(function () { return anim(C.beat([s.pv.total, s.ph.total], 2)); });
          }],
          ['changes the parts', function () { return [s.v, s.h]; }, function () {
            return anim(B.partPulse(parts(), 1));
          }],
          ['not the total area', function () { return [s.bottom, s.pv.el, s.ph.el, s.eq]; }, function () {
            return anim(B.fadeIn([s.bottom], 0.6));
          }]
        ]);
      },
      function () {
        return K.sayWith('s47Title', null, [
          ['the same total area', function () { return [s.pv.el, s.ph.el, s.eq, s.bottom]; }, function () {
            return anim(C.beat([s.pv.total, s.ph.total], 1));
          }]
        ]);
      },
      function () { return K.handOver(); }
    ]);
  }

  /* ======================================================================
   * The end
   * ====================================================================== */
  /* #endActions sits in the lesson, placed in board widths and centred on
     x: under Swifty's feet (`foot`, from Swifty.finale), or, with no
     Swifty, in the middle of the panel. */
  var END_GAP = 1.6;                   /* cqw from his feet to Play again */
  function placeEnd(foot) {
    var e = K.dom().endActions || document.getElementById('endActions');
    var x = foot ? foot.x : 50, y = foot ? foot.y + END_GAP : 30;
    e.style.left = x.toFixed(2) + 'cqw';
    e.style.top = y.toFixed(2) + 'cqw';
    M.set(e, { xPercent: -50 });
    return e;
  }
  function playEnd() {
    var foot = null;
    return K.seq([
      K.wipeBoard,
      function () {
        var S = global.Swifty;
        return Promise.resolve(S && S.finale ? S.finale() : null).then(function (f) { foot = f; });
      },
      function () {
        K.celebrate();
        return K.say('endWell', 'yes');
      },
      function () {
        K.lessonOver();
        /* his feet measured again: the line over him may have pushed him down */
        var S = global.Swifty;
        var e = placeEnd((S && S.foot && S.foot()) || foot);
        e.removeAttribute('hidden');
        var btn = document.getElementById('replayBtn');
        M.button3d(btn, { edge: 5 });
        B.controlIn(btn);
        return Flow.wait(0);
      }
    ]);
  }

  global.Pages.addSection({
    name: 'summary',
    scenes: [
      { name: 'summary', play: playSummary },
      { name: 'the end', play: playEnd }
    ],
    build: function () { gSum = document.getElementById('figSum'); },
    parts: function () { return [gSum].filter(Boolean); },
    reset: function () {
      if (gSum) gSum.textContent = '';
      var e = document.getElementById('endActions');
      if (e) e.setAttribute('hidden', '');
    }
  });
})(window);
