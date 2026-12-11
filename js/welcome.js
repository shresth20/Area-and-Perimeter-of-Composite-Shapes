/* ==========================================================================
 * welcome.js -- the welcome page
 * --------------------------------------------------------------------------
 * Welcome.show(onPlay) puts the title sign and Play up over the game's own
 * winter scene (css/backdrop.css, js/backdrop.js), so the background is the
 * same picture on the welcome page and in the lesson. The background is
 * already there and never builds or moves in: only its clouds, wind and
 * chimney smoke stir (js/backdrop.js). Only the UI comes in.
 * A tap on Play sends the sign up and away, sinks Play and calls onPlay as
 * they go, so the board comes up over the same, unchanged scene.
 *
 * THE INTRO, one gsap timeline (transform and opacity only):
 *   the title sign drops in from above and swings level; Play rises from
 *   below. Then Play breathes until it is tapped. Every distance is measured
 *   once, before the timeline is built, from where the piece sits to just
 *   past the window's edge.
 *
 *   A tap (or Enter, Space, Esc) during the intro skips to its end. Play
 *   stays disabled until it has landed, and the click that ends a skipping
 *   tap is ignored, so one tap never does both.
 *
 * prefers-reduced-motion: no intro, no loops; the sign and Play are simply
 * there.
 * Clean-up: hide() kills every timeline and removes the page.
 *
 * Load order: after js/vendor/gsap.min.js and js/motion.js, before
 * js/script.js.
 * ========================================================================== */
(function (global) {
  'use strict';

  var EDGE_GAP = 24;          /* px past the window's edge a piece starts from */

  var OUT = 'power3.out';     /* arriving: lands and settles */
  var IN = 'power2.in';       /* leaving: gathers speed on its way out */
  var SETTLE = 'back.out(1.2)';  /* a nudge past the mark, no bounce (Motion.POP) */

  var SIGN_AT = 0.15, SIGN_FOR = 0.8;
  var PLAY_AT = 0.75, PLAY_FOR = 0.7;
  var GLOW_AT = 1.05;         /* Play's glow and shadow (0.4 s), done as it lands */
  var SIGN_TILT = -4;         /* degrees; the sign swings level as it lands */

  var el = {};
  var intro = null, outro = null, loops = [];
  var shown = false, ready = false, gone = false, still = false;
  var swallow = false;        /* the click that ends a skipping tap is not a press */

  function reduced() { return !!(global.Motion && global.Motion.reducedMotion()); }

  /* ---- the intro ----------------------------------------------------------------- */

  /* how far a piece must move to start just past the window's edge, measured
     where it sits now (before any transform), in screen px */
  function startFrom(node, from) {
    var r = node.getBoundingClientRect();
    var vh = el.root.clientHeight;
    return from === 'top' ? { y: -(r.bottom + EDGE_GAP) } : { y: vh - r.top + EDGE_GAP };
  }

  function buildIntro() {
    /* measure first, then build: nothing is read mid-flight */
    var sign = startFrom(el.sign, 'top');
    /* tilted, one bottom corner hangs lower: start that much higher */
    sign.y -= el.sign.getBoundingClientRect().width / 2 * Math.abs(Math.sin(SIGN_TILT * Math.PI / 180));
    var play = startFrom(el.playWrap, 'bottom');

    el.sign.style.willChange = 'transform';
    el.playWrap.style.willChange = 'transform';
    return gsap.timeline({ paused: true, onComplete: arrive })
      .from(el.sign, {
        y: sign.y, rotation: SIGN_TILT, transformOrigin: '50% 0%',
        duration: SIGN_FOR, ease: SETTLE, immediateRender: true
      }, SIGN_AT)
      .from(el.playWrap, {
        y: play.y, scale: 0.6, duration: PLAY_FOR, ease: SETTLE, immediateRender: true
      }, PLAY_AT)
      .from([el.glow, el.shadow], { opacity: 0, duration: 0.4, ease: OUT, immediateRender: true }, GLOW_AT);
  }

  /* wait (briefly) until the sign, its title's font and Play can be drawn */
  function whenDrawn(cb) {
    var imgs = Array.prototype.slice.call(el.root.querySelectorAll('img'));
    var fonts = document.fonts && document.fonts.load;
    var left = imgs.length + (fonts ? 1 : 0), done = false;
    function finish() { if (!done) { done = true; cb(); } }
    function one() { if (--left <= 0) finish(); }
    if (!left) { finish(); return; }
    if (fonts) document.fonts.load('800 1em "Baloo 2"').then(one, one);
    imgs.forEach(function (im) {
      if (im.decode) im.decode().then(one, one);
      else if (im.complete) one();
      else { im.addEventListener('load', one); im.addEventListener('error', one); }
    });
    global.setTimeout(finish, 2500);                    /* never hold the page back long */
  }

  function skipIntro(e) {
    if (ready || gone || !intro) return;
    if (e.type === 'keydown') {
      if (['Enter', ' ', 'Escape'].indexOf(e.key) < 0) return;
      e.preventDefault();
    } else {
      swallow = true;                                   /* this tap's own click is not a press */
    }
    intro.progress(1);                                  /* lands everything ... */
    arrive();                                           /* ... and wakes Play (once) */
  }

  /* a new tap or key after the intro is a real one */
  function freshTap() { if (ready) swallow = false; }

  /* everything is in: Play wakes and breathes */
  function arrive() {
    if (ready) return;
    ready = true;
    el.root.removeEventListener('pointerdown', skipIntro);
    global.removeEventListener('keydown', skipIntro);
    el.sign.style.willChange = '';
    el.playWrap.style.willChange = '';
    el.play.disabled = false;
    if (still) { gsap.set(el.glow, { opacity: 0.7 }); return; }

    el.pop.style.willChange = 'transform';
    loops.push(gsap.to(el.pop, { scale: 1.05, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    loops.push(gsap.to(el.glow, { opacity: 1, scale: 1.15, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
  }

  /* ---- coming and going ----------------------------------------------------------- */

  function show(onPlay) {
    if (shown) return;
    shown = true;
    el.root = document.getElementById('welcome');
    el.sign = document.getElementById('welcomeSign');
    el.playWrap = document.getElementById('welcomePlayWrap');
    el.play = document.getElementById('welcomePlay');
    el.pop = el.play.querySelector('.welcome__pop');
    el.glow = el.playWrap.querySelector('.welcome__glow');
    el.shadow = el.playWrap.querySelector('.welcome__shadow');
    el.play.disabled = true;
    el.root.hidden = false;
    still = reduced();

    if (still) {
      arrive();
    } else {
      intro = buildIntro();
      el.root.addEventListener('pointerdown', skipIntro);
      global.addEventListener('keydown', skipIntro);
      whenDrawn(function () { if (intro && !gone) intro.play(); });
    }

    el.root.addEventListener('pointerdown', freshTap, true);
    global.addEventListener('keydown', freshTap, true);
    el.play.addEventListener('click', function () {
      if (!ready || gone) return;
      if (swallow) { swallow = false; return; }
      gone = true;
      el.play.disabled = true;
      if (global.Beats) global.Beats.sfx('click');
      if (onPlay) onPlay();
      leave();
    });
  }

  /* a small press, then the sign lifts away and Play sinks (ease-in: it is
     all leaving); the scene behind stays exactly as it is */
  function leave() {
    loops.forEach(function (t) { t.kill(); });
    loops = [];
    if (still) { hide(); return; }
    var lift = startFrom(el.sign, 'top').y;
    outro = gsap.timeline({ onComplete: hide })
      .to(el.pop, { scale: 0.9, duration: 0.12, ease: 'power2.out' })
      .to(el.sign, { y: lift, duration: 0.55, ease: IN }, '>')
      .to(el.playWrap, { scale: 0.6, opacity: 0, duration: 0.35, ease: IN }, '<');
  }

  function hide() {
    el.root.removeEventListener('pointerdown', skipIntro);
    el.root.removeEventListener('pointerdown', freshTap, true);
    global.removeEventListener('keydown', freshTap, true);
    global.removeEventListener('keydown', skipIntro);
    [intro, outro].concat(loops).forEach(function (t) { if (t) t.kill(); });
    intro = outro = null;
    loops = [];
    var moved = [el.root, el.sign, el.playWrap, el.pop, el.glow, el.shadow];
    gsap.killTweensOf(moved);
    moved.forEach(function (n) { n.style.willChange = ''; });
    el.root.hidden = true;
  }

  global.Welcome = { show: show, hide: hide };
})(window);
