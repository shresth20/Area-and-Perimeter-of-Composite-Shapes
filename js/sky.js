/* ==========================================================================
 * sky.js -- the twinkling stars, shared by the welcome page and the board
 * --------------------------------------------------------------------------
 * The night sky's stars: slim four-pointed sparkles and tiny dots. Each
 * fades and swells on its own beat -- a twinkle, nothing more.
 *
 *   Sky.layout(cfg)    the stars of one picture, as fractions of it. Seeded,
 *                      so the sky is the same on every visit.
 *   Sky.draw(...)      one frame of them, onto a canvas context.
 *   Sky.mount(el, cfg) a canvas of their own inside `el`, kept up to date
 *                      (resize, frame loop) until .stop() -- the board's sky.
 *   Sky.softDot()      the soft white dot every star and flake is stamped
 *                      from (the welcome page's snow shares it).
 *
 * cfg, all in the picture's own pixels:
 *   w, h      the picture's size
 *   seed      for the layout
 *   keepOut   [[x0, x1, y0, y1], ...] where no star may be (text, clouds,
 *             trees)
 *   fixed     [[x, y, size, kind?], ...] stars with a place of their own;
 *             kind 'big' carries a faint bloom as it peaks, default 'spark'
 *   fill      [[x0, x1, y0, y1, count, bias?], ...] regions to scatter
 *             stars over; a bias above 1 crowds them toward the region's top
 *   minGap    least distance between two scattered stars (default 34)
 *   still     true: one still frame, no twinkle (the board's sky)
 *
 * Time-based (requestAnimationFrame, delta time); canvas only, so nothing
 * here costs layout. prefers-reduced-motion: one still frame, no loop.
 *
 * Load order: before js/welcome.js and js/script.js.
 * ========================================================================== */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var TINTS = ['255,255,255', '255,244,205', '214,232,255'];
  var DPR_CAP = 1.5;
  var MOUNT_FPS = 30;           /* a slow twinkle needs no more, and the lesson has its own motion */

  var dot = null, sparks = null;

  function reduced() { return !!(global.Motion && global.Motion.reducedMotion()); }

  /* a small seeded generator */
  function seeded(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---- the sprites, drawn once ------------------------------------------------ */

  function softDot() {
    if (dot) return dot;
    dot = document.createElement('canvas');
    dot.width = dot.height = 64;
    var g = dot.getContext('2d');
    var grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return dot;
  }

  /* a slim four-pointed sparkle with a small bright core, in one tint */
  function makeSpark(rgb) {
    var S = 96, m = S / 2, r = m - 2, n = r * 0.075;
    var c = document.createElement('canvas');
    c.width = c.height = S;
    var g = c.getContext('2d');
    var halo = g.createRadialGradient(m, m, 0, m, m, r * 0.42);
    halo.addColorStop(0, 'rgba(' + rgb + ',.9)');
    halo.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgb(' + rgb + ')';
    g.beginPath();
    g.moveTo(m, m - r);
    g.quadraticCurveTo(m + n, m - n, m + r, m);
    g.quadraticCurveTo(m + n, m + n, m, m + r);
    g.quadraticCurveTo(m - n, m + n, m - r, m);
    g.quadraticCurveTo(m - n, m - n, m, m - r);
    g.closePath();
    g.fill();
    return c;
  }

  function sparkSprites() {
    if (!sparks) sparks = TINTS.map(makeSpark);
    return sparks;
  }

  /* ---- the layout ---------------------------------------------------------------- */

  function layout(cfg) {
    var rnd = seeded(cfg.seed || 1);
    var keep = cfg.keepOut || [];
    var gap = cfg.minGap || 34;
    var stars = [], placed = [];

    function open(x, y) {
      for (var i = 0; i < keep.length; i++) {
        var b = keep[i];
        if (x > b[0] - 6 && x < b[1] + 6 && y > b[2] - 6 && y < b[3] + 6) return false;
      }
      return true;
    }
    function add(x, y, kind, size) {
      stars.push({
        x: x / cfg.w, y: y / cfg.h, kind: kind, r: size,
        period: 1.6 + rnd() * 2.8,
        ph: rnd() * TAU,
        tint: (rnd() * 3) | 0
      });
      placed.push([x, y]);
    }

    (cfg.fixed || []).forEach(function (f) { add(f[0], f[1], f[3] || 'spark', f[2]); });

    (cfg.fill || []).forEach(function (f) {
      var made = 0, tries = 0, bias = f[5] || 1;
      while (made < f[4] && tries++ < f[4] * 60) {
        var x = f[0] + rnd() * (f[1] - f[0]);
        var y = f[2] + (f[3] - f[2]) * Math.pow(rnd(), bias);
        if (!open(x, y)) continue;
        var clear = true;
        for (var i = 0; i < placed.length; i++) {
          var dx = placed[i][0] - x, dy = placed[i][1] - y;
          if (dx * dx + dy * dy < gap * gap) { clear = false; break; }
        }
        if (!clear) continue;
        made++;
        if (rnd() < 0.26) add(x, y, 'spark', 5 + rnd() * 4.5);
        else add(x, y, 'dot', 1.3 + rnd() * 1.4);
      }
    });
    return stars;
  }

  /* ---- one frame ------------------------------------------------------------------ */

  /* W x H is the canvas's size in CSS pixels; picW the picture's width, so a
     star's size scales with the picture */
  function draw(ctx, W, H, clock, stars, picW) {
    var k = W / picW, sp = sparkSprites(), d0 = softDot();
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      /* a breath that lingers dim and flashes bright */
      var b = 0.5 + 0.5 * Math.sin((clock / s.period) * TAU + s.ph);
      b = b * b * (3 - 2 * b);
      var cx = s.x * W, cy = s.y * H;
      if (s.kind === 'dot') {
        var d = s.r * k * (0.8 + 0.4 * b);
        ctx.globalAlpha = 0.25 + 0.75 * b;
        ctx.drawImage(d0, cx - d, cy - d, d * 2, d * 2);
      } else {
        var r = s.r * k * (0.55 + 0.6 * b);
        ctx.globalAlpha = 0.3 + 0.7 * b;
        ctx.drawImage(sp[s.tint], cx - r, cy - r, r * 2, r * 2);
        if (s.kind === 'big') {
          var bloom = r * 1.5;
          ctx.globalAlpha = 0.35 * b;
          ctx.drawImage(d0, cx - bloom, cy - bloom, bloom * 2, bloom * 2);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---- a canvas of their own ------------------------------------------------------- */

  function mount(stage, cfg) {
    var canvas = document.createElement('canvas');
    canvas.className = 'sky__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    stage.appendChild(canvas);

    var ctx = canvas.getContext('2d');
    var stars = layout(cfg);
    var still = !!cfg.still || reduced();
    var W = 1, H = 1, dpr = 1, raf = 0, last = 0, acc = 0, clock = still ? 1.3 : 0, ro = null;

    function paint() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      draw(ctx, W, H, clock, stars, cfg.w);
    }
    function size() {
      W = Math.max(1, Math.round(stage.clientWidth));
      H = Math.max(1, Math.round(stage.clientHeight));
      dpr = Math.min(global.devicePixelRatio || 1, DPR_CAP);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      if (still) paint();
    }
    function tick(now) {
      raf = global.requestAnimationFrame(tick);
      var dt = Math.min(0.1, (now - last) / 1000);        /* a long pause is one short step */
      last = now;
      clock += dt;
      acc += dt;
      if (acc < 1 / MOUNT_FPS) return;
      acc = 0;
      paint();
    }

    size();
    if (global.ResizeObserver) { ro = new ResizeObserver(size); ro.observe(stage); }
    else global.addEventListener('resize', size);
    if (still) paint();
    else { last = performance.now(); raf = global.requestAnimationFrame(tick); }

    return {
      stop: function () {
        if (raf) global.cancelAnimationFrame(raf);
        raf = 0;
        if (ro) ro.disconnect(); else global.removeEventListener('resize', size);
        ro = null;
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    };
  }

  global.Sky = { layout: layout, draw: draw, mount: mount, softDot: softDot };
})(window);
