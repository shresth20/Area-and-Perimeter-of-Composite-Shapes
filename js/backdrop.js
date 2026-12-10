/* ==========================================================================
 * backdrop.js -- the winter scene behind the board, moving
 * --------------------------------------------------------------------------
 * css/backdrop.css lays the scene out. The same scene stands behind the
 * welcome page and the lesson, and it never builds in: it is simply there.
 * Three things move here, all on ONE requestAnimationFrame loop, time-based
 * (delta time):
 *
 *   CLOUDS  drift with the wind, left to right, each at its own pace: the
 *           big, near ones faster than the small, far one. Moved by
 *           transform alone -- a translate in % of the cloud's own width --
 *           and a cloud that leaves the picture on one side comes straight
 *           back in on the other.
 *   WIND    now and then a soft white streak of wind glides across the sky
 *           with the clouds, along a gentle wave: it grows out of nothing,
 *           runs, and thins away, sometimes with a fainter twin beside it.
 *           Drawn on a canvas over the clouds, under the land.
 *   SMOKE   puffs from the house's chimney. Each is born small, hidden
 *           behind the chimney's cap (the house is drawn over the smoke's
 *           canvas), rises out of it slowing as it climbs, swells, leans
 *           with the same wind, sways, and thins away. Drawn on a small
 *           canvas over the chimney, not over the whole scene.
 *
 * The twinkling stars are js/sky.js's (js/script.js mounts them).
 *
 *   Backdrop.start()  set it going; the smoke is already up when the first
 *                     frame shows. A second call while running does nothing.
 *   Backdrop.stop()   stop the loop and the resize observer, put the clouds
 *                     back where the picture has them, clear the smoke.
 *
 * prefers-reduced-motion: the clouds stay where the picture has them, no
 * wind blows and the smoke is one still plume. No loop.
 *
 * Load order: after js/motion.js, before js/script.js.
 * ========================================================================== */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var DPR_CAP = 1.5;
  var WIND = 1;                 /* +1: the wind blows from left to right */

  /* seconds each cloud takes to cross the whole picture once (keyed by its
     class, backdrop__cloud--<key>): the big near ones go faster than the
     small far one, so the sky has depth */
  var CLOUD_CROSS = { a: 110, b: 190, c: 125, d: 150 };

  /* The smoke, in the picture's own pixels (1672 x 941). `box` is the
     canvas's place, as css/backdrop.css puts it; `mouth` is the middle of the
     chimney's cap, a few px under its top edge, so a new puff starts hidden. */
  var SMOKE = {
    box: { x: 1530, y: 360, w: 142, h: 200 },
    mouth: { x: 1604, y: 553 },
    every: 0.34,                /* s between puffs, give or take a quarter */
    life: [4.2, 5.4],           /* s */
    rise: [23, 29],             /* px/s at first; a puff slows as it climbs */
    lean: 2.4,                  /* px the wind carries it: lean x age^1.6 */
    sway: [1.2, 1.9],           /* px of sway, gained per second of age */
    r0: [4.5, 6],               /* radius at birth, px */
    r1: [17, 23],               /* radius as it vanishes, px */
    peak: [0.72, 0.9],          /* its most opacity */
    warm: 6                     /* s played before the first frame */
  };

  /* The wind's streaks, in the picture's pixels, over the sky above the land
     (the mountains' tops are at y 551). */
  var GUST = {
    every: [1.3, 2.6],          /* s between streaks */
    most: 3,                    /* at once */
    y: [70, 480],
    x: [-120, 1250],            /* where a streak's head starts */
    speed: [280, 400],          /* px/s */
    len: [150, 260],            /* px, at its longest */
    travel: [520, 820],         /* px its head runs in its life */
    amp: [4, 9],                /* px of wave */
    wave: [150, 240],           /* px from crest to crest */
    width: [2, 3],              /* px */
    peak: [0.45, 0.7],          /* its most opacity */
    twin: 0.5                   /* the chance of a fainter twin beside it */
  };
  var WIND_DPR = 1;             /* soft lines need no more */

  var stage = null, canvas = null, ctx = null, sprite = null;
  var wind = null, wctx = null, gusts = [], untilGust = 0, windDrawn = false;
  var clouds = [], puffs = [];
  var running = false, still = false;
  var raf = 0, last = 0, clock = 0, untilPuff = 0;
  var ro = null;

  function reduced() { return !!(global.Motion && global.Motion.reducedMotion()); }
  function pick(range) { return range[0] + Math.random() * (range[1] - range[0]); }
  function smooth(a, b, x) {
    var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  /* ---- the clouds ---------------------------------------------------------------- */

  function findClouds() {
    clouds = [];
    var els = stage.querySelectorAll('.backdrop__cloud');
    for (var i = 0; i < els.length; i++) {
      var m = /backdrop__cloud--(\w+)/.exec(els[i].className);
      var cross = m && CLOUD_CROSS[m[1]];
      if (cross) clouds.push({ el: els[i], cross: cross, left: 0, w: 0 });
    }
  }

  /* where each cloud sits, as fractions of the picture's width (its place is
     css/backdrop.css's; a translate does not move offsetLeft) */
  function measureClouds() {
    var W = stage.clientWidth;
    if (!W) return;
    for (var i = 0; i < clouds.length; i++) {
      clouds[i].left = clouds[i].el.offsetLeft / W;
      clouds[i].w = clouds[i].el.offsetWidth / W;
    }
  }

  /* Distance travelled, in picture widths, wrapped so the cloud runs from
     just off the left edge (its right side at 0) to just off the right edge
     (its left side at 1) and round again: one lap is 1 + its own width. At
     clock 0 it is exactly where the picture has it. */
  function moveClouds() {
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      if (!c.w) continue;
      var lo = -(c.left + c.w), lap = 1 + c.w;
      var d = (WIND * clock) / c.cross - lo;
      d = lo + (((d % lap) + lap) % lap);
      c.el.style.transform = 'translate3d(' + ((d / c.w) * 100).toFixed(3) + '%,0,0)';
    }
  }

  /* ---- the smoke ------------------------------------------------------------------ */

  /* one soft puff, lit from the upper left, with the lavender rim of the
     scene's clouds */
  function makePuff() {
    var S = 64, m = S / 2;
    var c = document.createElement('canvas');
    c.width = c.height = S;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(m - 6, m - 7, 2, m, m, m);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(250,248,255,.95)');
    grad.addColorStop(0.75, 'rgba(228,222,248,.55)');
    grad.addColorStop(1, 'rgba(220,214,245,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    return c;
  }

  function newPuff(age) {
    return {
      t: age,
      life: pick(SMOKE.life),
      v: pick(SMOKE.rise),
      x0: SMOKE.mouth.x + (Math.random() - 0.5) * 6,
      sway: pick(SMOKE.sway),
      freq: 1.3 + Math.random() * 0.8,
      ph: Math.random() * TAU,
      r0: pick(SMOKE.r0),
      r1: pick(SMOKE.r1),
      peak: pick(SMOKE.peak)
    };
  }

  /* age every puff by dt, drop the spent ones, and let new ones out */
  function stepSmoke(dt) {
    var kept = [];
    for (var i = 0; i < puffs.length; i++) {
      puffs[i].t += dt;
      if (puffs[i].t < puffs[i].life) kept.push(puffs[i]);
    }
    puffs = kept;
    untilPuff -= dt;
    while (untilPuff <= 0) {
      puffs.push(newPuff(-untilPuff));                  /* born that long ago */
      untilPuff += SMOKE.every * (0.75 + Math.random() * 0.5);
    }
  }

  function paintSmoke() {
    if (!ctx) return;
    var b = SMOKE.box, s = canvas.width / b.w;          /* canvas px per picture px */
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s, -b.x * s, -b.y * s);  /* draw in the picture's pixels */
    for (var i = 0; i < puffs.length; i++) {            /* oldest (highest) first */
      var p = puffs[i], t = p.t, u = t / p.life;
      var y = SMOKE.mouth.y - p.v * t * (1 - 0.3 * u);
      var x = p.x0 + WIND * SMOKE.lean * Math.pow(t, 1.6) + Math.sin(p.ph + t * p.freq) * p.sway * t;
      var r = p.r0 + (p.r1 - p.r0) * (1 - (1 - u) * (1 - u));
      var a = p.peak * Math.min(1, t / 0.5) * (1 - smooth(0.3, 1, u));
      if (a <= 0.004) continue;
      ctx.globalAlpha = a;
      ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* ---- the wind ------------------------------------------------------------------- */

  function newGust() {
    var v = pick(GUST.speed);
    return {
      t: 0,
      life: pick(GUST.travel) / v,
      x0: pick(GUST.x),
      y: pick(GUST.y),
      v: v,
      len: pick(GUST.len),
      amp: pick(GUST.amp),
      k: TAU / pick(GUST.wave),
      ph: Math.random() * TAU,
      w: pick(GUST.width),
      peak: pick(GUST.peak),
      twin: Math.random() < GUST.twin
    };
  }

  function stepWind(dt) {
    var kept = [];
    for (var i = 0; i < gusts.length; i++) {
      gusts[i].t += dt;
      if (gusts[i].t < gusts[i].life) kept.push(gusts[i]);
    }
    gusts = kept;
    untilGust -= dt;
    if (untilGust <= 0) {
      if (gusts.length < GUST.most) gusts.push(newGust());
      untilGust = pick(GUST.every);
    }
  }

  /* one streak: a stretch of the wave y = y0 + amp sin(kx + ph), from its
     tail (clear) to its head (brightest) */
  function streak(head, len, y0, g, alpha, width) {
    var tail = head - WIND * len;
    if (Math.abs(head - tail) < 2 || alpha <= 0.01) return;
    var grad = wctx.createLinearGradient(tail, 0, head, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.65, 'rgba(255,255,255,' + (alpha * 0.75).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(255,255,255,' + alpha.toFixed(3) + ')');
    wctx.strokeStyle = grad;
    wctx.lineWidth = width;
    wctx.beginPath();
    var n = 20;
    for (var i = 0; i <= n; i++) {
      var x = tail + (head - tail) * (i / n);
      var y = y0 + Math.sin(x * g.k + g.ph) * g.amp;
      if (i) wctx.lineTo(x, y); else wctx.moveTo(x, y);
    }
    wctx.stroke();
  }

  function paintWind() {
    if (!wctx) return;
    if (!gusts.length && !windDrawn) return;            /* nothing new to clear */
    var s = wind.width / 1672;                          /* canvas px per picture px */
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.clearRect(0, 0, wind.width, wind.height);
    wctx.setTransform(s, 0, 0, s, 0, 0);
    wctx.lineCap = 'round';
    for (var i = 0; i < gusts.length; i++) {
      var g = gusts[i], u = g.t / g.life;
      var env = Math.sin(Math.PI * u);                  /* grows, runs, thins away */
      var head = g.x0 + WIND * g.v * g.t;
      streak(head, g.len * env, g.y, g, g.peak * env, g.w);
      if (g.twin) streak(head - WIND * 34, g.len * 0.6 * env, g.y + 13, g, g.peak * 0.6 * env, g.w * 0.75);
    }
    windDrawn = gusts.length > 0;
  }

  /* ---- sizing and the loop -------------------------------------------------------- */

  function size() {
    var dpr = Math.min(global.devicePixelRatio || 1, DPR_CAP);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (wind) {
      wind.width = Math.max(1, Math.round(wind.clientWidth * WIND_DPR));
      wind.height = Math.max(1, Math.round(wind.clientHeight * WIND_DPR));
      windDrawn = true;                                 /* repaint after a resize */
    }
    measureClouds();
    if (still) paintSmoke();                            /* a resize clears the canvas */
  }

  function tick(now) {
    raf = global.requestAnimationFrame(tick);
    var dt = Math.min(0.1, (now - last) / 1000);        /* a long pause is one short step */
    last = now;
    clock += dt;
    moveClouds();
    stepWind(dt);
    paintWind();
    stepSmoke(dt);
    paintSmoke();
  }

  /* ---- coming and going ------------------------------------------------------------ */

  function start() {
    if (running) return;
    stage = document.getElementById('backdrop');
    canvas = document.getElementById('backdropSmoke');
    wind = document.getElementById('backdropWind');
    if (!stage || !canvas) return;
    running = true;
    ctx = canvas.getContext('2d');
    wctx = wind ? wind.getContext('2d') : null;
    gusts = [];
    untilGust = 0.6;                                    /* the first streak soon after */
    sprite = sprite || makePuff();
    still = reduced();
    findClouds();

    /* play the chimney for a while first, so the plume is up already */
    puffs = [];
    untilPuff = 0;
    for (var t = 0; t < SMOKE.warm; t += 1 / 30) stepSmoke(1 / 30);

    size();
    if (global.ResizeObserver) { ro = new ResizeObserver(size); ro.observe(stage); }
    else global.addEventListener('resize', size);

    if (still) { paintSmoke(); return; }
    for (var i = 0; i < clouds.length; i++) clouds[i].el.style.willChange = 'transform';
    clock = 0;
    last = global.performance.now();
    raf = global.requestAnimationFrame(tick);
  }

  function stop() {
    if (!running) return;
    running = false;
    if (raf) global.cancelAnimationFrame(raf);
    raf = 0;
    if (ro) ro.disconnect(); else global.removeEventListener('resize', size);
    ro = null;
    for (var i = 0; i < clouds.length; i++) {
      clouds[i].el.style.transform = '';
      clouds[i].el.style.willChange = '';
    }
    if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
    if (wctx) { wctx.setTransform(1, 0, 0, 1, 0, 0); wctx.clearRect(0, 0, wind.width, wind.height); }
    puffs = [];
    gusts = [];
    ctx = null;
    wctx = null;
  }

  global.Backdrop = { start: start, stop: stop };
})(window);
