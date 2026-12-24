/* ==========================================================================
 * s9-end.js -- the end
 * Only Swifty and Play again: the board is cleared, Swifty glides from his
 * corner to the middle of the panel (js/swifty.js finale), celebrates and
 * says well done in his tablet over him, and Play again comes in under his
 * feet. No recap of the shapes or their numbers.
 * ========================================================================== */
(function (global) {
  'use strict';

  var K = global.Pages.kit, B = global.Beats, M = global.Motion, Flow = global.Flow;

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
    name: 'end',
    scenes: [{ name: 'the end', play: playEnd }],
    reset: function () {
      var e = document.getElementById('endActions');
      if (e) e.setAttribute('hidden', '');
    }
  });
})(window);
