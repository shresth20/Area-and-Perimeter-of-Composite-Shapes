/* ==========================================================================
 * geo.js -- triangles and parallelograms on the board, built from points
 * --------------------------------------------------------------------------
 * Every shape in the lesson is one group made here: the fill, and the
 * outline drawn as ONE closed path (so a pen can run round it with the dash
 * trick). Everything a page puts on a shape -- a base, a height, the little
 * right-angle square, an angle arc, a dimension line, a label with its
 * arrow, a glowing corner, a dock box -- is made by the helpers below from
 * the shape's own points, so nothing can drift from the corner it belongs to.
 *
 * The figure's units are the one SVG's 1000 x 440 viewBox; y runs down.
 * Every mark is made unseen (css/lesson.css) and the beats reveal it.
 *
 *   Geo.poly(host, pts, o)              -> { g, fill, edge, pts, centre }
 *   Geo.line(host, a, b, o)             a straight mark (base, height, side)
 *   Geo.square(host, at, toA, toB, o)   the right-angle square in a corner
 *   Geo.arc(host, at, toA, toB, o)      an angle arc in a corner
 *   Geo.label(host, text, at, o)        a word on the figure
 *   Geo.arrow(host, from, to, o)        a short straight arrow, open head
 *   Geo.measure(host, a, b, o)          a dimension line with its words
 *   Geo.dot / box / leader              a glowing corner, a dock box
 *
 * Load order: before js/animations.js
 * ========================================================================== */
(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';

  function round2(n) { return Math.round(n * 100) / 100; }
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }

  /* ---- vectors ------------------------------------------------------------ */
  function P(x, y) { return { x: x, y: y }; }
  function add(a, b) { return { x: a.x + b.x, y: a.y + b.y }; }
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
  function mul(a, k) { return { x: a.x * k, y: a.y * k }; }
  function len(v) { return Math.sqrt(v.x * v.x + v.y * v.y); }
  function unit(v) { var L = len(v) || 1; return { x: v.x / L, y: v.y / L }; }
  function perp(v) { return { x: -v.y, y: v.x }; }
  function lerp(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
  function mid(a, b) { return lerp(a, b, 0.5); }
  function dist(a, b) { return len(sub(a, b)); }
  function dot2(a, b) { return a.x * b.x + a.y * b.y; }
  function centroid(pts) {
    var c = { x: 0, y: 0 };
    pts.forEach(function (p) { c.x += p.x; c.y += p.y; });
    return { x: c.x / pts.length, y: c.y / pts.length };
  }
  /* The foot of the perpendicular from p onto the line through a and b. */
  function foot(p, a, b) {
    var u = unit(sub(b, a));
    return add(a, mul(u, dot2(sub(p, a), u)));
  }

  function pathOf(pts, open) {
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + round2(p.x) + ' ' + round2(p.y); }).join(' ');
    return open ? d : d + ' Z';
  }
  function seg(a, b) { return 'M' + round2(a.x) + ' ' + round2(a.y) + ' L' + round2(b.x) + ' ' + round2(b.y); }

  /* ---- the shape ------------------------------------------------------------
     The outline starts at pts[0] and runs round in order, so a pen drawing
     it sets out from the first corner. o: cls (on the group), tone (the fill's
     colour class: 'is-sky', 'is-sun', 'is-pink', 'is-mint', 'is-violet'). */
  function poly(host, pts, o) {
    o = o || {};
    var g = el('g', { 'class': 'tg' + (o.cls ? ' ' + o.cls : '') });
    var s = {
      g: g, pts: pts.map(function (p) { return { x: p.x, y: p.y }; }),
      fill: el('path', { 'class': 'tg__fill ' + (o.tone || 'is-sky') }, g),
      edge: el('path', { 'class': 'tg__edge' }, g)
    };
    s.set = function (list) {
      if (list) s.pts = list.map(function (p) { return { x: p.x, y: p.y }; });
      var d = pathOf(s.pts);
      s.fill.setAttribute('d', d);
      s.edge.setAttribute('d', d);
    };
    s.centre = function () { return centroid(s.pts); };
    s.set();
    if (host) host.appendChild(g);
    return s;
  }

  /* ---- marks ------------------------------------------------------------------ */

  /* A straight mark: a base, a height, an extension. o.cls: 'is-base',
     'is-height' (dashed), 'is-ext' (dashed), 'is-diag', ... */
  function line(host, a, b, o) {
    o = o || {};
    var p = el('path', { 'class': 'tg__line' + (o.cls ? ' ' + o.cls : ''), d: seg(a, b) }, host);
    p.a = a; p.b = b;
    return p;
  }

  /* The right-angle square in the corner `at`, its two sides laid along the
     directions toward toA and toB. size in figure units. */
  function square(host, at, toA, toB, o) {
    o = o || {};
    var s = o.size || 16;
    var u = mul(unit(sub(toA, at)), s), v = mul(unit(sub(toB, at)), s);
    var p1 = add(at, u), p2 = add(add(at, u), v), p3 = add(at, v);
    var sq = el('path', { 'class': 'tg__square' + (o.cls ? ' ' + o.cls : ''),
      d: 'M' + round2(p1.x) + ' ' + round2(p1.y) + ' L' + round2(p2.x) + ' ' + round2(p2.y) +
         ' L' + round2(p3.x) + ' ' + round2(p3.y) }, host);
    sq.at = at;
    return sq;
  }

  /* An angle arc in the corner `at`, between the rays toward toA and toB,
     always the inside (smaller) angle. */
  function arc(host, at, toA, toB, o) {
    o = o || {};
    var r = o.r || 26;
    var a0 = Math.atan2(toA.y - at.y, toA.x - at.x);
    var a1 = Math.atan2(toB.y - at.y, toB.x - at.x);
    var span = a1 - a0;
    while (span > Math.PI) span -= Math.PI * 2;
    while (span < -Math.PI) span += Math.PI * 2;
    var p0 = { x: at.x + r * Math.cos(a0), y: at.y + r * Math.sin(a0) };
    var p1 = { x: at.x + r * Math.cos(a0 + span), y: at.y + r * Math.sin(a0 + span) };
    var d = 'M' + round2(p0.x) + ' ' + round2(p0.y) +
            ' A' + r + ' ' + r + ' 0 0 ' + (span >= 0 ? 1 : 0) + ' ' + round2(p1.x) + ' ' + round2(p1.y);
    var a = el('path', { 'class': 'tg__arc' + (o.cls ? ' ' + o.cls : ''), d: d }, host);
    a.at = at;
    return a;
  }

  /* A word on the figure. o: cls, anchor ('start' | 'middle' | 'end'),
     rotate (degrees, about the word's own point). */
  function label(host, text, at, o) {
    o = o || {};
    var t = el('text', { 'class': 'figure-label tg__label' + (o.cls ? ' ' + o.cls : ''),
                         'text-anchor': o.anchor || 'middle', 'dominant-baseline': 'central',
                         x: round2(at.x), y: round2(at.y) }, host);
    if (o.rotate) t.setAttribute('transform', 'rotate(' + round2(o.rotate) + ' ' + round2(at.x) + ' ' + round2(at.y) + ')');
    t.textContent = text;
    t.at = at;
    return t;
  }

  /* A short straight arrow from a word to the mark it names: the shaft and
     an open chevron head on its tip. Hands back { g, line, head }. */
  var HEAD = 10, SPREAD = 32 * Math.PI / 180;
  function headPath(tip, from, size) {
    var back = Math.atan2(from.y - tip.y, from.x - tip.x);
    var h = size || HEAD;
    function barb(sign) {
      var a = back + sign * SPREAD;
      return round2(tip.x + Math.cos(a) * h) + ' ' + round2(tip.y + Math.sin(a) * h);
    }
    return 'M' + barb(1) + ' L' + round2(tip.x) + ' ' + round2(tip.y) + ' L' + barb(-1);
  }
  function arrow(host, from, to, o) {
    o = o || {};
    var g = el('g', { 'class': 'tg__arrow' + (o.cls ? ' ' + o.cls : '') }, host);
    return {
      g: g,
      line: el('path', { 'class': 'tg__arrow-line', d: seg(from, to) }, g),
      head: el('path', { 'class': 'tg__arrow-head', d: headPath(to, from) }, g)
    };
  }

  /* ---- the dimension line ------------------------------------------------------
     A measure between a and b, set `off` units to the side (positive is to
     the left of a -> b on screen): the two extension ticks out from the
     corners, the line with an arrowhead on each end, and its words (o.text)
     set `gap` further out -- level, or along the line with o.along (turned
     so it never reads upside down). Hands back { g, ticks, line, heads, label }. */
  function measure(host, a, b, o) {
    o = o || {};
    var off = o.off == null ? 30 : o.off;
    var u = unit(sub(b, a)), n = perp(u);
    if (off < 0) { n = mul(n, -1); off = -off; }
    var A = add(a, mul(n, off)), B = add(b, mul(n, off));
    var ext = o.ext == null ? 8 : o.ext;
    var g = el('g', { 'class': 'tg__measure' + (o.cls ? ' ' + o.cls : '') }, host);
    var ticks = el('path', { 'class': 'tg__measure-tick',
      d: seg(add(a, mul(n, 4)), add(A, mul(n, ext))) + ' ' + seg(add(b, mul(n, 4)), add(B, mul(n, ext))) }, g);
    var ln = el('path', { 'class': 'tg__measure-line', d: seg(A, B) }, g);
    var heads = el('path', { 'class': 'tg__measure-head',
      d: headPath(A, B, 11) + ' ' + headPath(B, A, 11) }, g);
    var m = { g: g, ticks: ticks, line: ln, heads: heads, label: null, a: A, b: B };
    if (o.text) {
      var gap = o.gap == null ? 22 : o.gap;
      var at = add(mid(A, B), mul(n, gap));
      if (o.at) at = o.at;
      var deg = 0;
      if (o.along) {
        deg = Math.atan2(u.y, u.x) * 180 / Math.PI;
        if (deg > 90) deg -= 180;
        if (deg < -90) deg += 180;
      }
      m.label = label(g, o.text, at, { cls: 'is-measure', rotate: deg, anchor: o.anchor });
    }
    m.parts = function () { return [ticks, ln, heads, m.label].filter(Boolean); };
    return m;
  }

  /* ---- a glowing corner ---------------------------------------------------------
     A halo breathing under a bright core, and a finger-sized hit area. */
  function dot(host, p, o) {
    o = o || {};
    var g = el('g', { 'class': 'tg__dot' + (o.cls ? ' ' + o.cls : '') }, host);
    var d = {
      g: g, p: p,
      halo: el('circle', { 'class': 'tg__dot-halo', cx: p.x, cy: p.y, r: (o.r || 8) * 2.6 }, g),
      core: el('circle', { 'class': 'tg__dot-core', cx: p.x, cy: p.y, r: o.r || 8 }, g),
      hit: o.hit ? el('circle', { 'class': 'tg__dot-hit', cx: p.x, cy: p.y, r: o.hitR || 34 }, g) : null
    };
    if (d.hit) {
      d.hit.setAttribute('role', 'button');
      d.hit.setAttribute('tabindex', '-1');
      d.hit.setAttribute('aria-label', global.T ? global.T('a11yCorner') : 'A corner');
    }
    return d;
  }

  /* ---- the dock box -----------------------------------------------------------
     A name in the tray, waiting to be filled: the same proportions and the
     same fully rounded ends, so a name that lands in one looks as if it was
     always that shape. Empty it is a dashed pill; answered it is solid
     green with a tick badge at its left and the word set beside it.
     p is the box's TOP-LEFT corner. */
  var BOX_W = 200, BOX_H = 44;
  function box(host, p, o) {
    o = o || {};
    var w = o.w || BOX_W, hh = o.h || BOX_H;
    var cy = p.y + hh / 2;
    var g = el('g', { 'class': 'tg__boxg' }, host);
    var b = { g: g, x: p.x, y: p.y, w: w, h: hh, centre: { x: p.x + w / 2, y: cy } };
    b.rect = el('rect', { 'class': 'tg__box', x: p.x, y: p.y, width: w, height: hh, rx: hh / 2 }, g);
    b.badge = el('g', { 'class': 'tg__badge' }, g);
    el('circle', { 'class': 'tg__badge-ring', cx: p.x + 24, cy: cy, r: 11 }, b.badge);
    el('path', { 'class': 'tg__badge-tick',
      d: 'M' + (p.x + 18.5) + ' ' + cy + ' L' + (p.x + 22.5) + ' ' + (cy + 4) +
         ' L' + (p.x + 29.5) + ' ' + (cy - 4.5) }, b.badge);
    b.text = el('text', { 'class': 'figure-label tg__box-text', 'text-anchor': 'middle',
                          'dominant-baseline': 'central', x: p.x + w / 2 + 10, y: cy + 1 }, g);
    b.rect.setAttribute('role', 'button');
    b.rect.setAttribute('aria-label', global.T ? global.T('a11yDropBox') : 'Drop a name here');
    return b;
  }

  global.Geo = {
    NS: NS, el: el, round2: round2,
    P: P, add: add, sub: sub, mul: mul, len: len, unit: unit, perp: perp, lerp: lerp, mid: mid,
    dist: dist, dot: dot2, centroid: centroid, foot: foot, pathOf: pathOf, seg: seg, headPath: headPath,
    poly: poly, line: line, square: square, arc: arc, label: label, arrow: arrow, measure: measure,
    corner: dot, box: box, BOX_W: BOX_W, BOX_H: BOX_H
  };
})(window);
