/* ==========================================================================
 * script.js -- the lesson starts
 * --------------------------------------------------------------------------
 * Once the words are loaded the winter scene is up (css/backdrop.css) --
 * the one background of the whole game, on the welcome page and behind the
 * board alike. It does not build in; only its clouds drift, its wind blows
 * and its chimney smokes (js/backdrop.js); its stars (js/sky.js) stand
 * still. The welcome page (js/welcome.js) brings the title sign and Play in
 * over it. Play sends them away and the lesson runs over the same,
 * unchanged scene: its opening scene (js/swifty.js) brings the board in.
 * The chimes and any recorded voice-over are fetched as it begins.
 *
 * index.html?backdrop shows that scene alone, without the welcome page or
 * the board.
 *
 * Play again (the end screen) runs the lesson again from the warm-up.
 *
 * Load order: last, after every section file (devnav.js, the dev bar, may
 * follow it).
 * ========================================================================== */
(function () {
  'use strict';

  var lesson = document.getElementById('lesson');
  var begun = false;

  /* The stars in the sky behind the board, in the backdrop picture's own
     pixels (1672 x 941, css/backdrop.css): the finished picture's own stars,
     where it has them, and a few more along the strip above the board, which
     is most of the sky the board leaves in sight. They shine behind the
     clouds, so a drifting cloud passes over them; the keep-out boxes are the
     Christmas tree and the house. */
  var BOARD_SKY = {
    w: 1672, h: 941, seed: 1210, minGap: 34, still: true,
    keepOut: [[0, 175, 470, 941], [1460, 1672, 500, 941]],
    fixed: [
      [572, 43, 14, 'big'], [1313, 82, 12], [157, 101, 11], [1473, 44, 6],
      [316, 24, 3, 'dot'], [414, 109, 2.8, 'dot'], [1056, 42, 2.8, 'dot'],
      [69, 47, 2.4, 'dot'], [1367, 238, 2.4, 'dot'], [150, 294, 2.4, 'dot'],
      [1594, 101, 2.2, 'dot'], [39, 338, 2.2, 'dot'], [299, 207, 2, 'dot'],
      [1547, 308, 2, 'dot'], [1633, 444, 2, 'dot'], [1412, 471, 2, 'dot'],
      [251, 473, 2, 'dot']
    ],
    fill: [[10, 1662, 6, 60, 10], [10, 1662, 60, 500, 12, 1.3]]
  };

  /* index.html?backdrop shows the winter scene alone, moving -- no welcome
     page, no board -- to look the backdrop over. */
  var BACKDROP_ONLY = /[?&]backdrop(?:[=&]|$)/.test(window.location.search);

  /* the scene: its stars shine, its clouds drift, its wind blows, its
     chimney smokes. Once, at load, for the welcome page and the lesson. */
  function scenery() {
    Sky.mount(document.getElementById('sceneSky'), BOARD_SKY);
    Backdrop.start();
  }

  function preload() {
    var A = window.GameAudio;
    if (!A) return;
    var urls = (window.Beats ? Beats.sounds() : []).concat(window.I18n && I18n.clips ? I18n.clips() : []);
    urls.forEach(function (u) { A.load(u); });
  }

  /* The lesson fades up, then runs. The board itself is not faded here: it
     stays hidden (css/style.css) until the opening scene brings it in, or
     js/swifty.js puts it up at once for any other scene -- fading it up here
     would show an empty board before the opening. Plain gsap, not Motion:
     the lesson's first scene resets Motion, which would cut this short. */
  function powerOn(done) {
    var M = window.Motion;
    var secs = M && M.reducedMotion() ? 0 : 0.8;
    gsap.fromTo(lesson, { opacity: 0 }, { opacity: 1, duration: secs, ease: 'power2.out', onComplete: done });
  }

  function begin() {
    if (begun) return;
    begun = true;
    Pages.init();
    preload();
    powerOn(function () { Pages.run(); });
  }

  document.getElementById('replayBtn').addEventListener('click', function () {
    if (window.Beats) Beats.sfx('click');
    var at = Pages.kit.sceneIndex('join shapes');
    Pages.runFrom(at < 0 ? 0 : at, 0);
  });

  /* The welcome page comes first. Play (a tap, so the browser lets sound
     start) wakes the lesson as the page fades: the board is inert until
     then, so nothing behind the welcome can be reached by Tab. */
  var scene = document.getElementById('scene');

  I18n.load(function () {
    I18n.applyStatic();
    scenery();
    if (BACKDROP_ONLY) {
      document.documentElement.classList.add('backdrop-only');
      return;
    }
    preload();
    scene.setAttribute('inert', '');
    Welcome.show(function () {
      scene.removeAttribute('inert');
      begin();
    });
  });
})();
