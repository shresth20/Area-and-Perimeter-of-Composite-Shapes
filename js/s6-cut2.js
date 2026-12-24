/* ==========================================================================
 * s6-cut2.js -- practice: the same shape cut the other way (storyboard 40-46)
 *   40  the shape back in one piece: join the glowing points (H to C)
 *   41  two rectangles: tap the top one
 *   42  its area? 20 / 18 / 9 cm2
 *   43  "5 x 4 = 20 cm2" in it: tap the bottom one
 *   44  its area? 50 / 30 / 15 cm2
 *   45  "10 x 5 = 50 cm2" in it: what is the area of the composite shape?
 *       100 / 70 / 90 cm2 (LxD review)
 *   46  the card: cut vertically 45 + 25 = 70, cut horizontally 20 + 50 = 70
 *
 * The shape starts in the middle of the board (nothing beside it while the
 * points are joined and the top part tapped) and glides to the left before
 * the first question comes in on the right.
 *
 * Every line is said with its cues (K.sayWith): what it names comes in, or
 * is lit, as it is heard, and the rest of the board steps back. The top
 * rectangle is blue and the bottom one green, on the figure and in the
 * words marked on the header.
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, C = global.Comp;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }

  var g = null;
  var FRAME = [150, 82, 30];

  /* A row of the card: "45 + 25 = 70 cm2", its total in a span of its own. */
  function sumRow(host, a, b, n) {
    var r = K.h('div', 'plate__row', host);
    var hot = C.markUp(r, T('exprSumEq', { a: a, b: b, n: n }), [{ s: T('unitCm2', { n: n }), cls: 'hot' }]);
    return { row: r, total: hot[0] };
  }

  /* ---- what a line lights ------------------------------------------------- */
  function asked(q) {
    var b = K.choices();
    return q ? [q.title, b.length ? b[0].parentNode : null] : [];
  }
  function rim(parts) {
    return anim(B.partPulse([].concat(parts).map(function (p) { return p.edge; }), 1));
  }
  function wrong(key, cues, remindKey) {
    return K.sayWith(key, 'no', cues).then(function () { K.unspot(); K.remind(remindKey); });
  }
  /* The question of one part's area. A wrong answer's reason: the part's
     outline traced (that was its perimeter), or the part ruled into 1 cm
     squares, the two lengths multiplied. sq: C.multiply. */
  function partQuestion(sq, part, values, addKey, added, remindKey) {
    var cues = {}, after = { wPerimLB: sq.away };
    cues.wPerimLB = function () {
      return [
        ["That's the perimeter", [part], sq.trace],
        ['Multiply', sq.els, function () { return sq.away().then(sq.both); }]
      ];
    };
    cues[addKey] = function () { return [[added, sq.els, sq.both]]; };
    after[addKey] = sq.away;
    return C.question({ title: 'qShape', values: values, right: 0, wrongs: { 1: 'wPerimLB', 2: addKey },
                        remind: remindKey, cues: cues, after: after });
  }

  function play() {
    var s, L;
    return K.seq([
      K.wipeBoard,

      /* ---- 40: one piece again; join the points --------------------------------------- */
      function () {
        s = C.areaL(g, C.frame(FRAME[0], FRAME[1], FRAME[2]));
        L = s.L;
        s.place(s.mid);
        return K.sayWith('a40Again', null, [
          ['this shape', function () { return [s.shape, s.marks]; }, function () { return s.show(true); }],
          ['Join the glowing', [s.dots], function () {
            return s.points(L.H, L.C).then(function (d) { s.pair = d; });
          }]
        ]);
      },
      function () {
        return K.turn(function () {
          return C.joinPoints(s.pair[0].g.parentNode, s.pair[0], s.pair[1], {
            onWrong: function () {
              return wrong('a33Wrong', [['the two glowing points', [s.dots]]], 'a40Title');
            }
          });
        });
      },
      function () { return s.cut(s.pair, 'h'); },

      /* ---- 41: tap the top rectangle ---------------------------------------------------- */
      function () {
        return K.sayWith('a41Tap', null, [
          ['We now have', function () { return s.pp.concat([s.cutLine]); }, function () { return s.split('h'); }],
          ['two rectangles', function () { return s.pp; }, function () { return rim(s.pp); }],
          ['Tap the top rectangle', function () { return [s.pp[0]]; }, function () { return rim(s.pp[0]); }, { ink: 'blue' }]
        ]);
      },
      function () {
        return K.turn(function () {
          return C.tapPart({
            right: s.pp[0], wrong: s.pp[1],
            onWrong: function () {
              return wrong('a41Wrong', [['the top rectangle', [s.pp[0]], null, { ink: 'blue' }]], 'a41Title');
            }
          });
        });
      },

      /* ---- 42: the top rectangle's area ---------------------------------------------- */
      function () {
        s.back = C.focusPart(s.pp[0], s.pp[1]);
        s.sq = C.multiply(s.pp[0], s.m.top, s.m.step, L.f.k);
        s.q = partQuestion(s.sq, s.pp[0], [20, 18, 9], 'a42Wrong9', '5 by 4', 'a42Title');
        /* the shape to the left, then the question beside it */
        return K.sayWith('a42Ask', null, [
          ['the top rectangle', function () { return [s.pp[0], s.m.top, s.m.step].concat(asked(s.q)); }, null, { ink: 'blue' }]
        ], function () {
          return Promise.all([s.slide(0), Flow.wait(300).then(function () { return s.q.show(); })]);
        });
      },
      function () { return s.q.ask(); },
      function () {
        var c = s.pp[0].centre();
        K.burstAt(c.x, c.y);
        return K.sayWith('a42Right', 'yes', [
          ['5 ×', s.sq.els, s.sq.across],
          ['× 4', s.sq.els, s.sq.down],
          ['= 20 cm²', function () { return [s.pp[0]].concat(s.topWords); }, function () {
            s.topWords = C.areaText(s.words, s.pp[0].centre(), 5, 4, 20);
            return Promise.all([anim(B.labelsIn(s.topWords, 0.2)), s.sq.away()]);
          }, { ink: 'blue' }]
        ], function () { return s.back(); });
      },
      function () { return K.handOver(); },

      /* ---- 43: "5 x 4 = 20 cm2"; tap the bottom rectangle ------------------------------- */
      function () {
        return K.sayWith('a43Tap', null, [
          ['the top rectangle', function () { return [s.pp[0]]; }, null, { ink: 'blue' }],
          ['20 square centimetres', function () { return [s.pp[0]].concat(s.topWords); }, function () {
            return anim(B.markPulse(s.topWords, 1));
          }, { ink: 'blue' }],
          ['tap the bottom rectangle', [s.pp[1]], function () { return rim(s.pp[1]); }, { ink: 'green' }]
        ], function () { return s.q.away(); });
      },
      function () {
        return K.turn(function () {
          return C.tapPart({
            right: s.pp[1], wrong: s.pp[0],
            onWrong: function () {
              return wrong('a43Wrong', [
                ['the top rectangle', [s.pp[0]], null, { ink: 'blue' }],
                ['tap the bottom rectangle', [s.pp[1]], null, { ink: 'green' }]
              ], 'a43Title');
            }
          });
        });
      },

      /* ---- 44: the bottom rectangle's area ------------------------------------------- */
      function () {
        s.back = C.focusPart(s.pp[1], s.pp[0]);
        s.sq = C.multiply(s.pp[1], s.m.bottom, s.m.side, L.f.k);
        s.q = partQuestion(s.sq, s.pp[1], [50, 30, 15], 'a44Wrong15', '10 by 5', 'a44Title');
        return K.sayWith('a44Ask', null, [
          ['the bottom rectangle', function () { return [s.pp[1], s.m.bottom, s.m.side].concat(asked(s.q)); }, null, { ink: 'green' }]
        ], function () { return s.q.show(); });
      },
      function () { return s.q.ask(); },
      function () {
        var c = s.pp[1].centre();
        K.burstAt(c.x, c.y);
        return K.sayWith('a44Right', 'yes', [
          ['10 ×', s.sq.els, s.sq.across],
          ['× 5', s.sq.els, s.sq.down],
          ['= 50 cm²', function () { return [s.pp[1]].concat(s.botWords); }, function () {
            s.botWords = C.areaText(s.words, s.pp[1].centre(), 10, 5, 50, { one: true });
            return Promise.all([anim(B.labelsIn(s.botWords)), s.sq.away()]);
          }, { ink: 'green' }]
        ], function () { return s.back(); });
      },
      function () { return K.handOver(); },

      /* ---- 45: the whole shape ------------------------------------------------------------ */
      function () {
        function totals() { return [s.topWords[1], s.botWords[0]]; }
        return K.sayWith('a38Ask', null, [
          ['the composite shape', function () { return s.pp.concat([s.words, s.cutLine]).concat(asked(s.q)); }]
        ], function () {
          return s.q.away().then(function () {
            s.q = C.question({
              title: 'qWhole', values: [100, 70, 90], right: 1,
              wrongs: { 0: 'wAddAreas2', 2: 'wAddAreas2' }, remind: 'a38Title',
              cues: {
                wAddAreas2: function () {
                  return [['Add the areas of the two rectangles', function () { return s.pp.concat(totals()); }, function () {
                    return anim(B.markPulse(totals(), 1));
                  }]];
                }
              }
            });
            return s.q.show();
          });
        });
      },
      function () { return s.q.ask(); },
      function () {
        K.burstAt(L.C.x, L.C.y + 40);
        return K.sayWith('a45Right', 'yes', [
          ['20 + 50', function () { return s.pp.concat([s.topWords[1], s.botWords[0]]); }, function () {
            return anim(B.markPulse([s.topWords[1], s.botWords[0]], 1));
          }],
          ['= 70 cm²', function () { return s.pp.concat([s.words]).concat(asked(s.q)); }, function () { return rim(s.pp); }]
        ]);
      },
      function () { return K.handOver(); },

      /* ---- 46: the same area, whichever way we cut ---------------------------------------- */
      function () {
        var out = s.q.away();
        var card = K.piece('plate', C.COL_X, 212);
        var v = K.h('div', 'plate__head', card);
        v.textContent = T('lblCutVColon');
        var vRow = sumRow(card, 45, 25, 70);
        var hHead = K.h('div', 'plate__head plate__head--gap', card);
        hHead.textContent = T('lblCutHColon');
        var hRow = sumRow(card, 20, 50, 70);
        M.set([v, vRow.row, hHead, hRow.row], { opacity: 0 });
        /* "Both methods": the card in, its two cuts row by row (the first
           cut, not on the board, then this one, lit with the shape); both
           totals breathe on "70 square centimetres"; the parts on "remains
           the same" */
        var shown = out;
        function then(fn) { shown = shown.then(fn); return shown; }
        return K.sayWith('a46Same', null, [
          ['Both methods', function () { return [card, s.words, s.cutLine].concat(s.pp); }, function () {
            return then(function () {
              return K.seq([
                function () { return anim(B.cardIn(card)); },
                function () { return anim(B.rowIn(v)); },
                function () { return anim(B.rowIn(vRow.row)); },
                function () { return anim(B.rowIn(hHead)); },
                function () { return anim(B.rowIn(hRow.row)); }
              ]);
            });
          }],
          ['70 square centimetres', [card], function () {
            return then(function () { return anim(C.beat([vRow.total, hRow.total], 2)); });
          }],
          ['remains the same', function () { return [card, s.words].concat(s.pp); }, function () {
            return rim(s.pp);
          }]
        ]);
      },
      function () { K.celebrate(); return K.handOver(); }
    ]);
  }

  global.Pages.addSection({
    name: 'cut2',
    scenes: [{ name: 'practice: cut horizontally', play: play }],
    build: function () { g = document.getElementById('figCut2'); },
    parts: function () { return g ? [g] : []; },
    reset: function () { if (g) g.textContent = ''; C.useSpace(null); }
  });
})(window);
