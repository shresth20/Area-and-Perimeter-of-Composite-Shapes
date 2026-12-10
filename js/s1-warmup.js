/* ==========================================================================
 * s1-warmup.js -- the warm-up (storyboard slides 2-5)
 * --------------------------------------------------------------------------
 *   (The title and Start are the welcome page now: js/welcome.js.)
 *   join    2  a rectangle and a square; the square is dragged onto its
 *              dashed place beside the rectangle
 *           3  the line between them fades: one composite shape, slid to
 *              the middle of the board; the two simple shapes it is made
 *              of are picked out as the definition is said. The header
 *              holds the definition -- no card repeating it.
 *   remove  4  a smaller rectangle is lifted out of a big one
 *           5  the hollow shape is a composite shape too (no card)
 * Every line is said with its cues (K.sayWith): the thing it names is lit,
 * and acted out, as it is named.
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, G = global.Geo, B = global.Beats, M = global.Motion, Flow = global.Flow, C = global.Comp;
  var P = G.P;
  function anim(a) { return Flow.anim(a); }

  var gWarm = null;

  /* ======================================================================
   * Slides 2-3 -- a square joined to a rectangle
   * ====================================================================== */
  var KW = 40;            /* units a cm: the joined shape is 400 x 360, the board's height */
  var HOME = 240;         /* the square waits this far right of its place */
  var CENTRE = 100;       /* joined, the shape slides this far right: the middle of the board */
  function playJoin() {
    var s = {};
    var Lw = C.L(C.frame(200, 40, KW));          /* the rectangle's top-left */
    var sqHome = Lw.sq.map(function (p) { return P(p.x + HOME, p.y); });
    return K.seq([
      K.wipeBoard,

      /* ---- 2: drag the square and join it to the rectangle ------------------ */
      function () {
        s.rect = G.poly(gWarm, Lw.rect, { tone: 'is-ice' });
        s.ghost = G.poly(gWarm, Lw.sq, { cls: 'is-ghost' });
        s.mover = G.el('g', {}, gWarm);
        s.sq = G.poly(s.mover, sqHome, { tone: 'is-ice' });
        return K.sayWith('w2Join', null, [
          ['a rectangle', [s.rect], function () { return anim(B.drawPoly(s.rect, { time: 1.0 })); }],
          ['a square', [s.rect, s.sq], function () { return anim(B.drawPoly(s.sq, { time: 0.9 })); }],
          ['join it to the rectangle', [s.rect, s.sq, s.ghost], function () { return anim(B.showPoly(s.ghost, 0.5)); }]
        ]);
      },
      function () {
        return K.turn(function () {
          return C.dragSnap({
            piece: s.sq, mover: s.mover, ghost: s.ghost, to: { x: -HOME, y: 0 },
            onWrong: function () {
              return K.sayWith('w2Wrong', 'no', [
                ['next to the rectangle', [s.rect, s.sq, s.ghost], function () { return anim(B.partPulse([s.ghost.edge], 2)); }]
              ]).then(function () { K.unspot(); K.remind('w2Drag'); });
            }
          });
        }).then(function (r) { s.drag = r; });
      },
      function () {
        var c = G.centroid(Lw.sq);
        if (!s.drag.auto) K.burstAt(c.x, c.y - 20);
        B.sfx('correct');
        return K.sayWith('w2Right', 'yes', [
          ['Well done', [s.rect, s.sq], function () { return anim(B.fadeTo([s.ghost.g], 0, 0.3)); }]
        ]);
      },
      function () { return K.handOver(); },

      /* ---- 3: one composite shape ------------------------------------------- */
      function () {
        s.cmover = G.el('g', {}, gWarm);
        s.comp = G.poly(s.cmover, Lw.pts, { tone: 'is-ice' });
        /* the two simple shapes it is made of, picked out as they are named */
        s.zRect = C.zone(s.cmover, Lw.rect, 'blue');
        s.zSq = C.zone(s.cmover, Lw.sq, 'green');
        return K.sayWith('w3Composite', null, [
          ['now joined', [s.comp], function () {
            /* the same fill, so only the outline changes: the join fades away */
            M.set([s.comp.fill], { opacity: 1 });
            M.set([s.rect.fill, s.sq.fill], { opacity: 0 });
            return Promise.all([
              anim(B.fadeIn([s.comp.edge], 0.7)),
              anim(B.fadeTo([s.rect.edge, s.sq.edge], 0, 0.7))
            ]);
          }],
          ['This is a composite shape', [s.comp], function () {
            return K.seq([
              function () { return anim(B.slideGroup(s.cmover, CENTRE, 0, 0.8)); },
              function () { return anim(B.partPulse([s.comp.edge], 1)); }
            ]);
          }],
          ['two or more simple shapes', [s.comp, s.zRect, s.zSq], function () {
            return C.flashZones([s.zRect, s.zSq], 1000);
          }]
        ]);
      },
      function () { return K.handOver(); }
    ]);
  }

  /* ======================================================================
   * Slides 4-5 -- a rectangle taken out of the middle
   * ====================================================================== */
  function playRemove() {
    var s = {};
    /* the big rectangle fills the board's height; the hole sits in its middle */
    var O = [P(250, 40), P(750, 40), P(750, 400), P(250, 400)];
    var I = [P(350, 130), P(650, 130), P(650, 310), P(350, 310)];
    return K.seq([
      K.wipeBoard,

      /* ---- 4: take out a smaller rectangle ------------------------------------ */
      function () {
        s.big = G.poly(gWarm, O, { tone: 'is-ice' });
        s.white = G.poly(gWarm, I, { tone: 'is-white' });
        s.hollow = C.hollow(gWarm, O, I, { tone: 'is-ice' });
        s.lift = G.el('g', {}, gWarm);
        s.piece = G.poly(s.lift, I, { tone: 'is-ice', cls: 'is-dashed' });
        return K.sayWith('w4Remove', null, [
          ['a big rectangle', [s.big], function () { return anim(B.drawPoly(s.big, { time: 1.2 })); }],
          ['a smaller rectangle', [s.big, s.piece], function () {
            return K.seq([
              function () {
                M.set(s.piece.fill, { opacity: 0 });
                return anim(B.drawDotted(s.piece.edge, 0.9));
              },
              function () { return anim(B.partPulse([s.piece.edge], 2)); }
            ]);
          }]
        ]);
      },
      function () {
        /* the piece is lifted out: underneath, the white hole */
        var c = G.centroid(I);
        M.set([s.white.fill, s.hollow.fill, s.hollow.edge, s.hollow.hole, s.piece.fill], { opacity: 1 });
        M.set([s.big.fill, s.big.edge], { opacity: 0 });
        return K.seq([
          function () {
            s.piece.g.classList.add('is-lifted');
            return anim(B.moveGroup(s.piece.g, { scale: 1.05 }, 0.35, 'power2.out', c.x + ' ' + c.y));
          },
          function () {
            return Promise.all([
              anim(B.moveGroup(s.lift, { x: 300, y: -40 }, 0.9, 'power2.in')),
              anim(B.fadeTo([s.lift], 0, 0.9))
            ]);
          }
        ]);
      },
      function () { return K.handOver(); },

      /* ---- 5: this is also a composite shape ---------------------------------- */
      function () {
        return K.sayWith('w5Also', null, [
          ['This is also a composite shape', [s.hollow], function () {
            return anim(B.partPulse([s.hollow.edge, s.hollow.hole], 1));
          }],
          ['A smaller rectangle', [s.hollow], function () { return anim(B.partPulse([s.hollow.hole], 2)); }],
          ['a bigger rectangle', [s.hollow], function () { return anim(B.partPulse([s.hollow.edge], 2)); }],
          ['removing one shape from another', [s.hollow], function () {
            return anim(B.partPulse([s.hollow.edge, s.hollow.hole], 1));
          }]
        ]);
      },
      function () { return K.handOver(); }
    ]);
  }

  global.Pages.addSection({
    name: 'warmup',
    scenes: [
      { name: 'join shapes', play: playJoin },
      { name: 'remove a shape', play: playRemove }
    ],
    build: function () {
      gWarm = document.getElementById('figWarm');
    },
    parts: function () { return [gWarm].filter(Boolean); },
    reset: function () {
      if (gWarm) gWarm.textContent = '';
    }
  });
})(window);
