/* ==========================================================================
 * audio.js -- every sound the game makes: the voice-over, the sound
 * effects and the music
 * --------------------------------------------------------------------------
 * Played through ONE AudioContext from clips fetched while the welcome page
 * is up (js/script.js, preload), not through an <audio> element per clip.
 *
 * Why: an <audio> element is a whole media player. It starts late -- on
 * Windows the first syllable could be heard a beat after its words were
 * typed, or lost -- because each play() has to wake the player (Chrome
 * suspends an idle one after a few seconds) and reopen the sound card
 * (Windows closes an idle output). With ~400 clips that is ~400 players,
 * more than some browsers will even make. A decoded clip on a context that
 * is already running starts on the next audio block, a few ms.
 *
 * Memory: a clip is kept as its Opus bytes (~15MB for every clip) and
 * decoded when it is first played (~3ms a clip). Decoded sound is ~200KB a
 * second, so only the most recently played clips stay decoded, up to
 * DECODED_BUDGET; the clips played over and over are kept for good.
 *
 * The music is the exception: a long loop decoded whole would be ~37MB, so
 * it is streamed from its file by one <audio> element (stream()) and, on
 * the context, routed through its bus like everything else.
 *
 * Three buses, each with a level of its own, into one output:
 *   voice   the voice-over -- the default, so I18n.say needs nothing
 *   sfx     the sound effects (js/sound.js)
 *   music   the background music
 * While a voice clip plays, the onVoice listeners are told, so the music
 * can be lowered under the words (js/sound.js does that).
 *
 * Where the bytes cannot be read -- a page opened from file://, where
 * fetch() is refused, or a browser that cannot decode WebM/Opus -- the
 * clips are played through <audio> elements as before, a few dozen kept
 * at a time, and the context is still kept running so the sound card does
 * not fall asleep between lines. Buses and fades are then applied to each
 * element's volume.
 *
 *   GameAudio.load(url)            -> Promise<bool>: the clip is here
 *   GameAudio.play(url, opts)      -> { done: Promise<bool>, stop(fade), volume(v, s) }
 *       opts: bus ('voice' | 'sfx' | 'music'), volume, rate, pan (-1..1),
 *             from, to (seconds: one stretch of the clip), loop,
 *             fadeIn (seconds), keep (never let its decoded copy go),
 *             onStart(at): told once it is playing, with the
 *             performance.now() at which it is HEARD -- the output's own
 *             latency included (a Bluetooth speaker can be 0.2 s behind),
 *             so what is shown with a voice can land as it is heard
 *       done: true when it ran to its end, false when it could not play
 *       or was stopped
 *   GameAudio.stream(url, opts)    -> { play(fadeIn), pause(fadeOut), volume(v, s), playing() }
 *   GameAudio.bus(name, v, s)      -> a bus's level, eased there over s seconds
 *   GameAudio.onVoice(fn)          -> fn(true) when a voice clip starts,
 *                                     fn(false) when none is playing
 *   GameAudio.warm(url)            -> decode ahead of time
 *   GameAudio.wake()               -> wake the context (from a tap)
 *
 * Load order: before js/i18n.js and js/animations.js
 * ========================================================================== */
var GameAudio = (function (global) {
  'use strict';

  var AC = global.AudioContext || global.webkitAudioContext;
  var FETCH_TRIES = 2;
  var DECODED_BUDGET = 48 * 1024 * 1024;    /* bytes of decoded sound kept   */
  var MAX_ELEMENTS = 48;                    /* <audio> elements kept (file:) */
  var RESUME_WAIT = 600;                    /* ms a play waits for the context */
  var READY_WAIT = 15000;                   /* ms an <audio> load may take   */
  var BUSES = ['voice', 'sfx', 'music'];

  var local = false;
  try { local = global.location.protocol === 'file:'; } catch (e) {}
  /* Bytes, decoded by the context: the way every clip is played, unless
     this turns out to be impossible (see probe). */
  var byBuffer = !!AC && !local && typeof global.fetch === 'function';

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function busOf(name) { return BUSES.indexOf(name) >= 0 ? name : 'voice'; }

  /* ---- the context ------------------------------------------------------ */
  /* Made by the first tap (see wake): a context made before one starts
     suspended, and the browser warns about it in the console. */
  var ctx = null;
  var out = null;
  var busNode = Object.create(null);        /* bus name -> GainNode          */
  var level = { voice: 1, sfx: 1, music: 1 };   /* each bus's level          */
  function context() {
    if (ctx || !AC) return ctx;
    try { ctx = new AC({ latencyHint: 'interactive' }); }
    catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; } }
    if (ctx) {
      out = ctx.createGain();
      out.connect(ctx.destination);
      BUSES.forEach(function (b) {
        var g = ctx.createGain();
        g.gain.value = level[b];
        g.connect(out);
        busNode[b] = g;
      });
    }
    return ctx;
  }
  /* What decodes the clips loaded before that tap: an offline context needs
     no tap, and its sound plays on the live one all the same. 48 kHz is the
     rate Opus is recorded at. */
  var decoder = null;
  function decodingContext() {
    if (ctx) return ctx;
    if (!decoder) {
      var OAC = global.OfflineAudioContext || global.webkitOfflineAudioContext;
      try { decoder = OAC ? new OAC(1, 1, 48000) : null; } catch (e) { decoder = null; }
    }
    return decoder || context();
  }

  /* A browser only lets sound start from a tap or a key, so the context is
     woken by every one of them -- not just the first: a phone call or a
     backgrounded tab can put it back to sleep. Capture phase, so it is
     running before the tap's own handler asks for a sound. */
  function wake(ev) {
    /* a click the game dispatches itself is no tap, and the browser
       would refuse it */
    if (ev && ev.isTrusted === false) return;
    var c = context();
    if (!c || c.state === 'running' || c.state === 'closed') return;
    try { c.resume(); } catch (e) {}
    /* Safari only unlocks on a sound actually started inside the gesture */
    try {
      var s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, c.sampleRate);
      s.connect(c.destination);
      s.start(0);
    } catch (e) {}
  }
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (type) {
    global.addEventListener(type, wake, true);
  });
  /* iOS: through the media channel, so the ring/silent switch does not
     mute the lesson the way it mutes a ringtone */
  try {
    if (global.navigator.audioSession) global.navigator.audioSession.type = 'playback';
  } catch (e) {}

  /* Resolves true once the context is running, false if it is not allowed
     to (no tap yet) within RESUME_WAIT. */
  function running() {
    /* No tap yet: the browser would refuse, and say so in the console. */
    var ua = global.navigator.userActivation;
    if (!ctx && ua && !ua.hasBeenActive) return Promise.resolve(false);
    var c = context();
    if (!c) return Promise.resolve(false);
    if (c.state === 'running') return Promise.resolve(true);
    return new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(c.state === 'running'); }, RESUME_WAIT);
      var done = function () { clearTimeout(t); resolve(c.state === 'running'); };
      try { c.resume().then(done, done); } catch (e) { done(); }
    });
  }

  /* ---- levels that move ------------------------------------------------- */
  /* On the context: a gain eased on the audio clock, from wherever it is. */
  function ramp(param, v, seconds) {
    if (!ctx) { param.value = v; return; }
    var now = ctx.currentTime;
    try {
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
      else { param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); }
      if (seconds > 0) param.linearRampToValueAtTime(v, now + seconds);
      else param.setValueAtTime(v, now);
    } catch (e) { param.value = v; }
  }
  /* On an <audio> element: its volume, eased a frame at a time (time-based;
     at once while the page is hidden, when no frames come). */
  var tweens = [];
  var tweenRaf = 0;
  var players = new Set();                  /* element states whose volume follows a bus */
  function apply(st) {
    try { st.el.volume = clamp01(st.vol * st.fade * level[st.bus]); } catch (e) {}
  }
  function changed(obj) {
    if (obj === level) players.forEach(apply);
    else if (obj && obj.el) apply(obj);
  }
  function tween(obj, key, to, seconds, done) {
    tweens = tweens.filter(function (t) { return !(t.obj === obj && t.key === key); });
    if (!(seconds > 0) || global.document.hidden || !global.requestAnimationFrame) {
      obj[key] = to;
      changed(obj);
      if (done) done();
      return;
    }
    tweens.push({ obj: obj, key: key, from: obj[key], to: to, t0: performance.now(), ms: seconds * 1000, done: done });
    if (!tweenRaf) tweenRaf = global.requestAnimationFrame(stepTweens);
  }
  function stepTweens(now) {
    tweenRaf = 0;
    var list = tweens;
    tweens = [];
    var left = [];
    list.forEach(function (t) {
      var k = Math.min(1, Math.max(0, (now - t.t0) / t.ms));
      t.obj[t.key] = t.from + (t.to - t.from) * k;
      changed(t.obj);
      if (k < 1) left.push(t);
      else if (t.done) t.done();
    });
    tweens = left.concat(tweens);
    if (tweens.length) tweenRaf = global.requestAnimationFrame(stepTweens);
  }

  /* A bus's level (0..1), eased over `seconds`. */
  function bus(name, v, seconds) {
    name = busOf(name);
    v = clamp01(v);
    if (busNode[name]) ramp(busNode[name].gain, v, seconds || 0);
    if (players.size) tween(level, name, v, seconds || 0);
    else level[name] = v;
  }

  /* ---- who is speaking ---------------------------------------------------- */
  var talking = 0;
  var voiceFns = [];
  function tell(on) { voiceFns.forEach(function (fn) { try { fn(on); } catch (e) {} }); }
  function voiceStart() { if (++talking === 1) tell(true); }
  function voiceEnd() { talking = Math.max(0, talking - 1); if (!talking) tell(false); }
  function onVoice(fn) { if (typeof fn === 'function') voiceFns.push(fn); }

  /* ---- bytes ------------------------------------------------------------ */
  var bytes = Object.create(null);          /* url -> ArrayBuffer (encoded)  */
  var fetching = Object.create(null);       /* url -> Promise<bool>          */

  function fetchBytes(url, tries) {
    return global.fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return r.arrayBuffer();
    }).then(function (b) {
      if (!b || !b.byteLength) throw new Error('empty ' + url);
      bytes[url] = b;
      return true;
    }).catch(function () {
      return tries > 1 ? fetchBytes(url, tries - 1) : false;
    });
  }

  /* ---- decoded sound, most recently played first ------------------------ */
  var decoded = new Map();                  /* url -> AudioBuffer (LRU)      */
  var kept = Object.create(null);           /* url -> true: never let go     */
  var decodedSize = 0;
  var decoding = Object.create(null);       /* url -> Promise<AudioBuffer>   */

  function sizeOf(buf) { return buf.length * buf.numberOfChannels * 4; }
  function remember(url, buf) {
    decoded.set(url, buf);
    decodedSize += sizeOf(buf);
    var it = decoded.keys();
    while (decodedSize > DECODED_BUDGET && decoded.size > 1) {
      var old = it.next();
      if (old.done) break;
      if (kept[old.value] || old.value === url) continue;
      decodedSize -= sizeOf(decoded.get(old.value));
      decoded.delete(old.value);
    }
  }
  function decodeBytes(b) {
    var c = decodingContext();
    if (!c) return Promise.reject(new Error('no audio'));
    return new Promise(function (resolve, reject) {
      /* the callback form as well: older Safari has no promise here */
      var p = c.decodeAudioData(b, resolve, reject);
      if (p && p.then) p.then(resolve, reject);
    });
  }
  /* The clip as sound, or null when it cannot be had. Its bytes are kept
     encoded: decodeAudioData takes the buffer it is given away, so it is
     handed a copy. */
  function decode(url) {
    var hit = decoded.get(url);
    if (hit) {
      decoded.delete(url);                  /* to the fresh end of the LRU   */
      decoded.set(url, hit);
      return Promise.resolve(hit);
    }
    if (decoding[url]) return decoding[url];
    var got = bytes[url] ? Promise.resolve(true) : load(url);
    var p = decoding[url] = got.then(function (ok) {
      if (!ok || !bytes[url]) return null;
      return decodeBytes(bytes[url].slice(0)).then(function (buf) {
        remember(url, buf);
        return buf;
      }, function () { return null; });
    }).then(function (buf) {
      delete decoding[url];
      return buf;
    });
    return p;
  }

  /* One clip decoded before anything else, to learn whether this browser
     can decode WebM/Opus at all; if not, every clip goes by <audio>. */
  var probed = null;
  function probe(url) {
    if (!probed) {
      probed = decode(url).then(function (buf) {
        if (!buf) byBuffer = false;
        return byBuffer;
      });
    }
    return probed;
  }

  /* ---- <audio> elements (file://, or no Web Audio) ----------------------- */
  /* Kept most recently played last, and never more than MAX_ELEMENTS: each
     one is a media player, and a phone will not make more than a few dozen. */
  var elements = new Map();                 /* url -> HTMLAudioElement (LRU) */
  function release(a) {
    try { a.removeAttribute('src'); a.load(); } catch (e) {}
  }
  function keepElement(url, a) {
    elements.set(url, a);
    var it = elements.keys();
    while (elements.size > MAX_ELEMENTS) {
      var old = it.next();
      if (old.done) break;
      var el = elements.get(old.value);
      if (old.value === url || !el.paused) continue;
      elements.delete(old.value);
      release(el);
    }
  }
  function element(url) {
    var a = elements.get(url);
    if (a) { elements.delete(url); elements.set(url, a); return a; }
    a = new global.Audio();
    a.preload = 'auto';
    a.src = url;
    keepElement(url, a);
    return a;
  }
  /* true once a player could play the clip through; false on an error. A
     slow disk is not a broken clip, so a wait that runs out counts as
     loaded. The player is kept while there is room, for the first lines. */
  function elementReady(url) {
    return new Promise(function (resolve) {
      var a = new global.Audio();
      var t = setTimeout(function () { finish(!a.error); }, READY_WAIT);
      function finish(ok) {
        clearTimeout(t);
        a.removeEventListener('canplaythrough', yes);
        a.removeEventListener('error', no);
        if (ok && !elements.has(url) && elements.size < MAX_ELEMENTS) keepElement(url, a);
        else release(a);
        resolve(ok);
      }
      function yes() { finish(true); }
      function no() { finish(false); }
      a.addEventListener('canplaythrough', yes);
      a.addEventListener('error', no);
      a.preload = 'auto';
      a.src = url;
    });
  }
  /* An element plays at its own speed with its pitch moved, as a buffer
     does -- not time-stretched, which smears a short sound. */
  function varispeed(a, rate) {
    a.playbackRate = rate || 1;
    try { a.preservesPitch = false; a.mozPreservesPitch = false; a.webkitPreservesPitch = false; } catch (e) {}
  }

  /* ---- loading ---------------------------------------------------------- */
  /* load(url): the clip fetched (or, without fetch, readied by an element).
     Resolves true when it is here and playable, false when it is missing. */
  function load(url) {
    if (!url) return Promise.resolve(false);
    if (bytes[url]) return Promise.resolve(true);
    if (fetching[url]) return fetching[url];
    var p = fetching[url] = (byBuffer ? fetchBytes(url, FETCH_TRIES) : elementReady(url))
      .then(function (ok) {
        delete fetching[url];
        /* the first clip in also tells whether this browser decodes them */
        if (ok && byBuffer && !probed) return probe(url).then(function () { return ok; });
        return ok;
      });
    return p;
  }
  function warm(url) {
    if (url && byBuffer) decode(url);
  }

  /* ---- playing ---------------------------------------------------------- */
  /* How far behind the context's clock the speaker is, in ms: capped, as a
     browser that over-reports it would hold every line back. */
  var LATENCY_CAP = 400;
  function heardAt() {
    var c = ctx, s = 0;
    if (c) s = (c.outputLatency || 0) + (c.baseLatency || 0);
    return performance.now() + Math.min(LATENCY_CAP, Math.max(0, s * 1000));
  }
  function tellStarted(o) {
    if (typeof o.onStart !== 'function') return;
    try { o.onStart(heardAt()); } catch (e) {}
  }
  function silent() {
    return { done: Promise.resolve(false), stop: function () {}, volume: function () {} };
  }

  function playBuffer(url, o) {
    var source = null, gain = null, panner = null, cut = false, started = false, resolveDone;
    var done = new Promise(function (r) { resolveDone = r; });
    var settled = false;
    var bus = busOf(o.bus);
    var vol = o.volume != null ? o.volume : 1;
    function unhook() {
      if (source) { source.onended = null; try { source.disconnect(); } catch (e) {} }
      if (gain) { try { gain.disconnect(); } catch (e) {} }
      if (panner) { try { panner.disconnect(); } catch (e) {} }
    }
    /* sounding: a fade-out still running -- left connected until it ends */
    function settle(ok, sounding) {
      if (settled) return;
      settled = true;
      if (!sounding) unhook();
      if (started && bus === 'voice') voiceEnd();
      resolveDone(ok);
    }
    Promise.all([decode(url), running()]).then(function (r) {
      var buf = r[0], live = r[1];
      if (cut) return;
      if (!buf && !bytes[url]) return settle(false);   /* missing: silence */
      if (!buf) {
        /* here but would not decode: let a player try this one clip */
        var h = playElement(url, o);
        handle.stop = function (fade) { cut = true; h.stop(fade); };
        handle.volume = h.volume;
        return h.done.then(function (ok) { settle(ok); });
      }
      if (!live) return settle(false);
      var c = context();
      source = c.createBufferSource();
      source.buffer = buf;
      if (o.loop) source.loop = true;
      if (o.rate) source.playbackRate.value = o.rate;
      gain = c.createGain();
      gain.gain.value = o.fadeIn ? 0 : vol;
      source.connect(gain);
      var tail = gain;
      if (o.pan && c.createStereoPanner) {
        panner = c.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, o.pan));
        gain.connect(panner);
        tail = panner;
      }
      tail.connect(busNode[bus] || out);
      source.onended = function () { settle(!cut); unhook(); };
      var from = Math.max(0, o.from || 0);
      if (from >= buf.duration) from = o.loop ? from % buf.duration : 0;
      if (o.to != null && !o.loop) source.start(0, from, Math.max(0, o.to - from));
      else source.start(0, from);
      started = true;
      if (bus === 'voice') voiceStart();
      if (o.fadeIn) ramp(gain.gain, vol, o.fadeIn);
      tellStarted(o);
    });
    var handle = {
      done: done,
      /* stop(fade): at once, or faded out over `fade` seconds */
      stop: function (fade) {
        if (cut) return;
        cut = true;
        if (source && gain && fade > 0 && ctx) {
          ramp(gain.gain, 0, fade);
          try { source.stop(ctx.currentTime + fade + 0.02); } catch (e) {}
          settle(false, true);
          return;
        }
        if (source) { try { source.stop(0); } catch (e) {} }
        settle(false);
      },
      volume: function (v, seconds) {
        vol = v;
        if (gain && !cut) ramp(gain.gain, v, seconds || 0);
      }
    };
    return handle;
  }

  function playElement(url, o) {
    var a = element(url);
    var st = { el: a, bus: busOf(o.bus), vol: o.volume != null ? o.volume : 1, fade: o.fadeIn ? 0 : 1 };
    var settled = false, started = false, timer = 0, resolveDone;
    var done = new Promise(function (r) { resolveDone = r; });
    function settle(ok, sounding) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      a.removeEventListener('ended', onEnd);
      a.removeEventListener('error', onErr);
      if (!sounding) players.delete(st);
      if (started && st.bus === 'voice') voiceEnd();
      resolveDone(ok);
    }
    function onEnd() { settle(true); }
    function onErr() { settle(false); }
    /* the end of a stretch (o.to), timed from when it is heard */
    function stretch() {
      if (o.to == null || o.loop || settled) return;
      var ms = Math.max(0, (o.to - (o.from || 0)) / (o.rate || 1) * 1000);
      timer = setTimeout(function () { try { a.pause(); } catch (e) {} settle(true); }, ms);
    }
    a.addEventListener('ended', onEnd);
    a.addEventListener('error', onErr);
    try {
      a.loop = !!o.loop;
      varispeed(a, o.rate);
      a.currentTime = Math.max(0, o.from || 0);
      players.add(st);
      apply(st);
      var p = a.play();
      started = true;
      if (st.bus === 'voice') voiceStart();
      if (p && p.then) p.then(function () { tellStarted(o); stretch(); }, function () { settle(false); });
      else { tellStarted(o); stretch(); }
      if (o.fadeIn) tween(st, 'fade', 1, o.fadeIn);
    } catch (e) { settle(false); }
    return {
      done: done,
      stop: function (fade) {
        if (settled) return;
        if (fade > 0) {
          settle(false, true);
          tween(st, 'fade', 0, fade, function () {
            try { a.pause(); a.currentTime = 0; } catch (e) {}
            players.delete(st);
          });
          return;
        }
        try { a.pause(); a.currentTime = 0; } catch (e) {}
        settle(false);
      },
      volume: function (v, seconds) { tween(st, 'vol', v, seconds || 0); }
    };
  }

  /* play(url, opts): one sound, from its start (or opts.from). Sounds may
     overlap; the caller stops the one it is replacing. */
  function play(url, opts) {
    var o = opts || {};
    if (!url) return silent();
    if (o.keep) kept[url] = true;
    return byBuffer ? playBuffer(url, o) : playElement(url, o);
  }

  /* ---- a long sound, streamed: the music ------------------------------------
     One <audio> element of its own (never one of the kept players, which
     are let go when paused), looping by default. On the context it is
     routed through its bus, so its level moves on the audio clock and holds
     on iOS, where an element's own volume cannot be set. */
  function stream(url, opts) {
    var o = opts || {};
    var a = new global.Audio();
    a.preload = 'auto';
    a.loop = o.loop !== false;
    a.src = url;
    var st = { el: a, bus: busOf(o.bus || 'music'), vol: o.volume != null ? o.volume : 1, fade: 0 };
    var gain = null, routed = false, tried = false, wanted = false, pauseTimer = 0;
    function route() {
      if (tried) return;
      tried = true;
      if (!byBuffer) return;
      var c = context();
      if (!c || !c.createMediaElementSource) return;
      try {
        var node = c.createMediaElementSource(a);
        gain = c.createGain();
        gain.gain.value = 0;
        node.connect(gain);
        gain.connect(busNode[st.bus] || out);
        routed = true;
      } catch (e) { routed = false; }
    }
    function level01() { return clamp01(st.vol * st.fade); }
    function fadeTo(f, seconds, then) {
      clearTimeout(pauseTimer);
      if (routed) {
        st.fade = f;
        ramp(gain.gain, level01(), seconds || 0);
        if (then) pauseTimer = setTimeout(then, (seconds || 0) * 1000 + 30);
        return;
      }
      players.add(st);
      tween(st, 'fade', f, seconds || 0, then);
    }
    var api = {
      el: a,
      /* play(fadeIn): from where it was, faded in over fadeIn seconds */
      play: function (fadeIn) {
        wanted = true;
        route();
        varispeed(a, 1);
        if (!routed) apply(st);
        var p = null;
        try { p = a.play(); } catch (e) { p = null; }
        if (p && p.catch) p.catch(function () {});
        fadeTo(1, fadeIn || 0);
        return p;
      },
      /* pause(fadeOut): faded out, then paused where it is */
      pause: function (fadeOut) {
        wanted = false;
        fadeTo(0, fadeOut || 0, function () { if (!wanted) { try { a.pause(); } catch (e) {} } });
      },
      volume: function (v, seconds) {
        st.vol = clamp01(v);
        if (routed) ramp(gain.gain, level01(), seconds || 0);
        else tween(st, 'vol', st.vol, seconds || 0);
      },
      playing: function () { return wanted && !a.paused; }
    };
    return api;
  }

  return {
    load: load,
    play: play,
    stream: stream,
    warm: warm,
    bus: bus,
    onVoice: onVoice,
    wake: wake,
    /* how the clips are being played: 'buffer' or 'element' */
    mode: function () { return byBuffer ? 'buffer' : 'element'; },
    context: context
  };
})(window);
