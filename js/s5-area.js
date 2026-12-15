/* ==========================================================================
 * s5-area.js -- the area, cut one way (storyboard slides 32-39)
 * The shape stands on the left with its lengths; the questions, their
 * answers and the area card come in on the right. While nothing stands
 * beside it -- the points to join, the part to tap -- it glides to the
 * middle of the board, and back to the left before a question comes in.
 *   32  the orange boundary fades; the inside fills left to right: the card
 *   33  join the glowing points: the cut
 *   34  a rectangle and a square: tap the rectangle
 *   35  its area? 45 / 28 / 14 cm2
 *   36  "5 x 9 = 45 cm2" in it: tap the square
 *   37  its area? 25 / 20 / 10 cm2
 *   38  "5 x 5 = 25 cm2" in it: the whole shape? 70 / 20 / 38 cm2
 *   39  the two areas fly into the card: 45 + 25 = 70 cm2
 *
 * Every line is said with its cues (K.sayWith): what it names comes in, or
 * is lit, as it is heard, and the rest of the board steps back. The
 * rectangle is blue and the square green, on the figure and in the words
 * marked on the header.
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, C = global.Comp;
  var P = G.P;
  function T(k, r) { return global.T(k, r); }
  function anim(a) { return Flow.anim(a); }

  var g = null;
  var FRAME = [150, 82, 30];

  /* The inside of the shape filling with colour from left to right: a
     stronger fill under the shape, shown through a clip whose rectangle
     widens from the left edge. */
  function sweep(s) {
    var L = s.L, f = L.f;
    var id = 'areaSweep' + Date.now();
    var clip = G.el('clipPath', { id: id }, s.base);
    var x0 = L.A.x - 8, y0 = L.A.y - 8;
    var r = G.el('rect', { x: x0, y: y0, width: 10 * f.k + 16, height: 9 * f.k + 16 }, clip);
    var fill = G.poly(null, L.pts, { tone: 'is-blue' });
    fill.g.setAttribute('clip-path', 'url(#' + id + ')');
    s.base.insertBefore(fill.g, s.shape.g);
    M.set([fill.g, fill.fill], { opacity: 1 });
    s.sweep = fill;
    var tl = M.timeline();
    tl.fromTo(r, { scaleX: 0, svgOrigin: x0 + ' ' + y0 }, { scaleX: 1, svgOrigin: x0 + ' ' + y0, duration: M.dur(1.5), ease: 'power1.inOut' });
    /* a soft brush stroke under the 1.5 s fill (silent under Skip) */
    tl.call(function () { if (global.Sound) global.Sound.cue('brush', { el: fill.g }); }, null, 0);
    return tl;
  }

  /* The working of an area set in a part: "5 x 9" over "= 45 cm2". */
  function areaIn(s, part, a, b, n) {
    var words = C.areaText(s.words, part.centre(), a, b, n);
    return { words: words, shown: anim(B.labelsIn(words, 0.2)) };
  }

  /* ---- what a line lights ------------------------------------------------- */
  /* A question's title and answers (laid out as soon as it is shown). */
  function asked(q) {
    var b = K.choices();
    return q ? [q.title, b.length ? b[0].parentNode : null] : [];
  }
  /* Lengths breathing once as they are named. */
  function lens(ms) {
    return anim(B.partPulse(ms.map(function (m) { return m.line || m; }), 1));
  }
  /* A part's outline breathing once. */
  function rim(part) { return anim(B.partPulse([part.edge], 1)); }
  /* A wrong answer's reason, acted out as it is said; then the whole board
     back, and the instruction on the header again. */
  function wrong(key, cues, remindKey) {
    return K.sayWith(key, 'no', cues).then(function () { K.unspot(); K.remind(remindKey); });
  }

  function play() {
    var s, L;
    return K.seq([
      K.wipeBoard,
      function () {
        s = C.areaL(g, C.frame(FRAME[0], FRAME[1], FRAME[2]));
        L = s.L;
        s.bound = G.line(s.cutG, L.A, L.A, { cls: 'is-bound' });
        s.bound.setAttribute('d', G.pathOf(L.pts));
      },

      /* ---- 32: the space inside ------------------------------------------------------ */
      function () {
        return K.sayWith('a32Area', null, [
          ['the perimeter', [s.bound], function () { return anim(B.growLine(s.bound, 0.8)); }],
          ['find the area', function () { return [s.shape, s.bound, s.marks]; }, function () { return s.show(true); }],
          /* the inside fills as "this shape" is said, then the card:
             area measures the space inside */
          ['this shape', function () { return [s.shape, s.sweep, s.card]; }, function () {
            return anim(B.fadeTo([s.bound], 0, 0.45)).then(function () { return anim(sweep(s)); }).then(function () {
              s.card = C.idea(C.COL_X, 200, 'cardArea', { w: C.COL_W });
              return anim(B.cardIn(s.card));
            });
          }]
        ]);
      },
      function () { return K.handOver(); },

      /* ---- 33: cut it: join the glowing points --------------------------------------- */
      function () {
        if (s.bound.parentNode) s.bound.parentNode.removeChild(s.bound);
        /* the card goes, then the shape glides to the middle: nothing is
           beside it until the first question */
        var out = anim(B.cardOut([s.card])).then(function () { return s.slide(s.mid); });
        return K.sayWith('a33Cut', null, [
          ['divide this composite shape', function () { return [s.shape, s.sweep]; }],
          ['Join the glowing', [s.dots], function () {
            return s.points(L.C, L.J).then(function (d) { s.pair = d; });
          }]
        ]).then(function () { return out; });
      },
      function () {
        return K.turn(function () {
          return C.joinPoints(s.pair[0].g.parentNode, s.pair[0], s.pair[1], {
            onWrong: function () {
              return wrong('a33Wrong', [['the two glowing points', [s.dots]]], 'a33Title');
            }
          });
        });
      },
      function () { return s.cut(s.pair, 'v'); },

      /* ---- 34: tap the rectangle ------------------------------------------------------ */
      function () {
        return K.sayWith('a34Tap', null, [
          ['We now have', function () { return s.pp.concat([s.cutLine]); }, function () { return s.split('v'); }],
          ['a rectangle', function () { return [s.pp[0]]; }, function () { return rim(s.pp[0]); }, { ink: 'blue' }],
          ['a square', function () { return [s.pp[1]]; }, function () { return rim(s.pp[1]); }, { ink: 'green' }],
          ['Tap the rectangle', function () { return [s.pp[0]]; }, null, { ink: 'blue' }]
        ]);
      },
      function () {
        return K.turn(function () {
          return C.tapPart({
            right: s.pp[0], wrong: s.pp[1],
            onWrong: function () {
              return wrong('a34Wrong', [
                ['the square', [s.pp[1]], null, { ink: 'green' }],
                ['Tap the rectangle', [s.pp[0]], null, { ink: 'blue' }]
              ], 'a34Title');
            }
          });
        });
      },

      /* ---- 35: the rectangle's area ---------------------------------------------------- */
      function () {
        s.back = C.focusPart(s.pp[0], s.pp[1]);
        s.q = C.question({
          title: 'qShape', values: [45, 28, 14], right: 0,
          wrongs: { 1: 'wPerimLB', 2: 'a35Wrong14' }, remind: 'a35Title',
          cues: {
            wPerimLB: function () {
              return [
                ["That's the perimeter", [s.pp[0]], function () { return rim(s.pp[0]); }],
                ['the length by the breadth', [s.pp[0], s.m.top, s.m.left], function () { return lens([s.m.top, s.m.left]); }]
              ];
            },
            a35Wrong14: function () {
              return [['5 by 9', [s.pp[0], s.m.top, s.m.left], function () { return lens([s.m.top, s.m.left]); }]];
            }
          }
        });
        /* the shape back to the left, then the question beside it */
        return K.sayWith('a35Ask', null, [
          ['the rectangle', function () { return [s.pp[0], s.m.top, s.m.left].concat(asked(s.q)); }, null, { ink: 'blue' }]
        ], function () { return s.slide(0).then(function () { return s.q.show(); }); });
      },
      function () { return s.q.ask(); },
      function () {
        var c = s.pp[0].centre();
        K.burstAt(c.x, c.y);
        return K.sayWith('a35Right', 'yes', [
          ['5 × 9', [s.pp[0], s.m.top, s.m.left], function () { return lens([s.m.top, s.m.left]); }],
          ['= 45 cm²', function () { return [s.pp[0]].concat(s.rectWords); }, function () {
            var a = areaIn(s, s.pp[0], 5, 9, 45);
            s.rectWords = a.words;
            return a.shown;
          }, { ink: 'blue' }]
        ], function () { return s.back(); });
      },
      function () { return K.handOver(); },

      /* ---- 36: "5 x 9 = 45 cm2"; tap the square ---------------------------------------- */
      function () {
        return K.sayWith('a36Tap', null, [
          ['the rectangle', function () { return [s.pp[0]]; }, null, { ink: 'blue' }],
          ['45 square centimetres', function () { return [s.pp[0]].concat(s.rectWords); }, function () {
            return anim(B.markPulse(s.rectWords, 1));
          }, { ink: 'blue' }],
          ['tap the square', [s.pp[1]], function () { return rim(s.pp[1]); }, { ink: 'green' }]
        ], function () { return s.q.away(); });
      },
      function () {
        return K.turn(function () {
          return C.tapPart({
            right: s.pp[1], wrong: s.pp[0],
            onWrong: function () {
              return wrong('a36Wrong', [
                ['the rectangle', [s.pp[0]], null, { ink: 'blue' }],
                ['tap the square', [s.pp[1]], null, { ink: 'green' }]
              ], 'a36Title');
            }
          });
        });
      },

      /* ---- 37: the square's area -------------------------------------------------------- */
      function () {
        s.back = C.focusPart(s.pp[1], s.pp[0]);
        s.q = C.question({
          title: 'qShape', values: [25, 20, 10], right: 0,
          wrongs: { 1: 'a37Wrong20', 2: 'a37Wrong10' }, remind: 'a37Title',
          cues: {
            a37Wrong20: function () {
              return [
                ["That's the perimeter", [s.pp[1]], function () { return rim(s.pp[1]); }],
                ['the side length by itself', [s.pp[1], s.m.side], function () { return lens([s.m.side]); }]
              ];
            },
            a37Wrong10: function () {
              return [['5 by 5', [s.pp[1], s.m.side], function () { return lens([s.m.side]); }]];
            }
          }
        });
        return K.sayWith('a37Ask', null, [
          ['the square', function () { return [s.pp[1], s.m.side].concat(asked(s.q)); }, null, { ink: 'green' }]
        ], function () { return s.q.show(); });
      },
      function () { return s.q.ask(); },
      function () {
        var c = s.pp[1].centre();
        K.burstAt(c.x, c.y);
        return K.sayWith('a37Right', 'yes', [
          ['5 × 5', [s.pp[1], s.m.side], function () { return lens([s.m.side]); }],
          ['= 25 cm²', function () { return [s.pp[1]].concat(s.sqWords); }, function () {
            var a = areaIn(s, s.pp[1], 5, 5, 25);
            s.sqWords = a.words;
            return a.shown;
          }, { ink: 'green' }]
        ], function () { return s.back(); });
      },
      function () { return K.handOver(); },

      /* ---- 38: the whole shape ---------------------------------------------------------- */
      function () {
        function totals() { return [s.rectWords[1], s.sqWords[1]]; }
        return K.sayWith('a38Ask', null, [
          ['the composite shape', function () { return s.pp.concat([s.words, s.cutLine]).concat(asked(s.q)); }, function () {
            s.pp.forEach(function (p) { p.g.classList.add('is-soft'); });
          }]
        ], function () {
          return s.q.away().then(function () {
            s.q = C.question({
              title: 'qWhole', values: [70, 20, 38], right: 0,
              wrongs: { 1: 'wSubtracted', 2: 'wPerimAdd' }, remind: 'a38Title',
              cues: {
                wSubtracted: function () {
                  return [['Add the two areas', function () { return s.pp.concat(totals()); }, function () {
                    return anim(B.markPulse(totals(), 1));
                  }]];
                },
                wPerimAdd: function () {
                  return [
                    ["That's the perimeter", function () { return [s.wBound]; }, function () {
                      if (!s.wBound) {
                        s.wBound = G.line(s.cutG, L.A, L.A, { cls: 'is-bound' });
                        s.wBound.setAttribute('d', G.pathOf(L.pts));
                      }
                      return anim(B.fadeIn([s.wBound], 0.3));
                    }],
                    ['Add the areas', function () { return s.pp.concat(totals()); }, function () {
                      return Promise.all([anim(B.fadeTo([s.wBound], 0, 0.3)), anim(B.markPulse(totals(), 1))]);
                    }]
                  ];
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
        return K.sayWith('a38Right', 'yes', [
          ['45 + 25', function () { return s.pp.concat([s.rectWords[1], s.sqWords[1]]); }, function () {
            return anim(B.markPulse([s.rectWords[1], s.sqWords[1]], 1));
          }],
          ['= 70 cm²', function () { return s.pp.concat([s.words]).concat(asked(s.q)); }]
        ]);
      },
      function () { return K.handOver(); },

      /* ---- 39: 45 + 25 = 70 cm2 ---------------------------------------------------------- */
      function () { return s.q.away(); },
      function () {
        s.pp.forEach(function (p) { p.g.classList.remove('is-soft'); });
        var plate = K.piece('plate plate--centre', C.COL_X, 205);
        K.h('div', 'plate__head', plate).textContent = T('plateArea');
        var r1 = K.h('div', 'plate__row', plate);
        var nums = C.markUp(r1, T('exprEqSum', { a: 45, b: 25 }), [{ s: '45', cls: 'num' }, { s: '25', cls: 'num' }]);
        var r2 = K.h('div', 'plate__row', plate);
        var total = C.markUp(r2, T('exprEqCm2', { n: 70 }), [{ s: T('unitCm2', { n: 70 }), cls: 'hot' }]);
        M.set(nums, { opacity: 0 });
        M.set(r2, { opacity: 0 });
        /* the card and the rectangle's 45 flown into it as "45" is said,
           the square's 25 on "and 25", the total on "to get 70" */
        var f45 = null, f25 = null;
        return K.sayWith('a39Total', null, [
          ['45', function () { return [s.pp[0], s.rectWords[1], plate]; }, function () {
            f45 = anim(B.cardIn(plate)).then(function () {
              return anim(C.fly('45', s.rectWords[1].at, nums[0], function () { M.set(nums[0], { opacity: 1 }); }));
            });
            return f45;
          }, { ink: 'blue' }],
          ['and 25', function () { return [s.pp[1], s.sqWords[1], plate]; }, function () {
            f25 = Promise.resolve(f45).then(function () {
              return anim(C.fly('25', s.sqWords[1].at, nums[1], function () { M.set(nums[1], { opacity: 1 }); }));
            });
            return f25;
          }, { ink: 'green' }],
          ['to get 70', [plate], function () {
            return Promise.all([f45, f25]).then(function () { return anim(B.rowIn(r2)); })
                          .then(function () { return anim(C.beat(total, 2)); });
          }],
          ['The area of the composite', function () { return s.pp.concat([plate]); }, function () {
            return anim(B.partPulse([s.pp[0].edge, s.pp[1].edge], 1));
          }]
        ]);
      },
      function () { K.celebrate(); return K.handOver(); }
    ]);
  }

  global.Pages.addSection({
    name: 'area',
    scenes: [{ name: 'area: cut vertically', play: play }],
    build: function () { g = document.getElementById('figArea'); },
    parts: function () { return g ? [g] : []; },
    reset: function () { if (g) g.textContent = ''; C.useSpace(null); }
  });
})(window);
