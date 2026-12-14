/* نسخة ٢ — محرّك التعرف القرآني داخل الصفحة.
   النموذج (132 ميجا) مرفق داخل التطبيق ويُقدَّم من خادم داخلي على 127.0.0.1،
   والصوت يصل من الغلاف (record) كـ PCM 16kHz عبر __fcPush.
   الكود الرقمي (mel + CTC) هو نفسه الذي تحقق منه على تلاوة الأنعام ٦:١. */
(function () {
  'use strict';
  if (window.__fcEngine) return;
  var SRV = '';
  /* ---- the page's own storage, made safe ----
     The page keeps its report history, settings, mistake log and paused session in
     localStorage. That storage belongs to the address the page is served on, so if the
     address ever changes the report reads nothing. The app keeps a copy of those four keys
     and writes them back before the page's own script runs. */
  var KEYS = ['tas16_history', 'tas16_settings', 'tas16_mistakes', 'tas16_session'];
  var storeOk = true, storeErr = '', lastSent = {};
  function lsTest() {
    try { localStorage.setItem('__fcProbe', '1'); localStorage.removeItem('__fcProbe'); return true; }
    catch (e) { storeErr = String((e && e.name ? e.name + ': ' : '') + (e && e.message ? e.message : e)); return false; }
  }
  function storeRestore() {
    try {
      var b = window.__tasmeaStore || {};
      for (var i = 0; i < KEYS.length; i++) {
        var k = KEYS[i];
        if (b[k] != null && localStorage.getItem(k) === null) localStorage.setItem(k, b[k]);
      }
    } catch (e) { storeOk = false; storeErr = String(e && e.message ? e.message : e); }
  }
  storeOk = lsTest();
  storeRestore();
  function storeMirror() {
    for (var i = 0; i < KEYS.length; i++) {
      var k = KEYS[i], v = null;
      try { v = localStorage.getItem(k); } catch (e) { continue; }
      if (v !== null && v !== lastSent[k]) {
        lastSent[k] = v;
        try { window.flutter_inappwebview.callHandler('storeSave', { k: k, v: v }); } catch (e) {}
      }
    }
  }
  setInterval(storeMirror, 3000);
  try { window.addEventListener('pagehide', storeMirror); document.addEventListener('visibilitychange', storeMirror); } catch (e) {}
  var KEY = 'tasmee_engine';
  var SAMPLE_RATE = 16000;
  var CAP_SECONDS = 16;          // أطول مقطع يُفكّ كاملًا قبل أن يُقفل كنتيجة نهائية
  var MIN_SECONDS = 0.6;         // أقل صوت يستحق فكًّا
  var FIRST_SECONDS = 2.0;       // أول نتيجة تنتظر ثانيتين: النافذة القصيرة تعطي كلمات مشوّهة
  var state = {
    ort: null, session: null, ready: false, loading: false, failed: '',
    buf: [], bufLen: 0, committed: '', lastText: '', running: false,
    decoding: false, lastMs: 0, timer: null, firstPartialAt: 0,
    gen: 0, gated: false, gateUntil: 0, winSec: 12, emitted: '', cand: null, candN: 0, prevFull: ''
  };
  var FB = null, WIN = null, W = null, B = null, TOK = null;

  /* ---------------- settings row ---------------- */
  function engineChoice() {
    try { return localStorage.getItem(KEY) === 'stt' ? 'stt' : 'fc'; } catch (e) { return 'fc'; }
  }
  function paintRow() {
    var box = document.getElementById('setEngine');
    if (!box) return;
    var cur = engineChoice();
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      if (b.getAttribute('data-e') === cur) b.classList.add('on'); else b.classList.remove('on');
    });
  }
  function ensureRow() {
    if (document.getElementById('setEngine')) { paintRow(); return; }
    var mode = document.getElementById('setMode');
    if (!mode) return;
    var row = mode.closest ? mode.closest('.setrow') : null;
    if (!row || !row.parentNode) return;
    var el = document.createElement('div');
    el.className = 'setrow';
    el.id = 'rowEngine';
    el.innerHTML =
      '<span class="lab">محرّك التعرف<span class="hint">النموذج الجديد: نموذج مخصص لتلاوة القرآن، يعمل داخل التطبيق بلا إنترنت — التبديل يُطبَّق من الجلسة التالية</span></span>' +
      '<div class="segctl" id="setEngine">' +
      '<button data-e="fc">النموذج الجديد</button>' +
      '<button data-e="stt">المحرّك الحالي</button>' +
      '</div>';
    row.parentNode.insertBefore(el, row.nextSibling);
    el.querySelector('#setEngine').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button[data-e]') : null;
      if (!b) return;
      try { localStorage.setItem(KEY, b.getAttribute('data-e')); } catch (e) {}
      paintRow();
      if (window.__tasmeeSR && window.__tasmeeSR.status) {
        window.__tasmeeSR.status('engine=' + engineChoice() + ' (next session)');
      }
    });
    paintRow();
  }
  /* the report tab must never look empty without saying why: while a session is paused,
     nothing is written to the report yet, and only «إنهاء» records it */
  var lastHistLen = -1, savedAt = 0;
  function histLen() {
    try { return (JSON.parse(localStorage.getItem('tas16_history') || '[]') || []).length; } catch (e) { return -1; }
  }
  function reportHint() {
    try {
      var sec = document.getElementById('view-progress');
      if (!sec) return;
      var el = document.getElementById('fcPausedHint');
      var n = histLen();
      if (lastHistLen >= 0 && n > lastHistLen) savedAt = Date.now();
      lastHistLen = n;
      var on = false;
      try { on = (typeof paused !== 'undefined') && paused === true; } catch (e) { on = false; }
      var justSaved = savedAt && (Date.now() - savedAt) < 7000;
      if (!on && !justSaved) { if (el) el.style.display = 'none'; return; }
      if (!on && justSaved) {
        var t2 = 'تم حفظ الجلسة في التقرير ✓';
        if (!el) {
          el = document.createElement('p'); el.id = 'fcPausedHint'; el.className = 'small';
          el.style.cssText = 'margin:10px 2px 0;padding:9px 12px;border-radius:10px;background:#e8f5ec;' +
            'color:#14532d;border:1px solid #b7ddc2;line-height:1.5';
          sec.insertBefore(el, sec.firstChild);
        }
        el.style.cssText = 'margin:10px 2px 0;padding:9px 12px;border-radius:10px;background:#e8f5ec;' +
          'color:#14532d;border:1px solid #b7ddc2;line-height:1.5';
        if (el.textContent !== t2) el.textContent = t2;
        el.style.display = 'block';
        return;
      }
      var text = 'عندك جلسة متوقفة عند آخر كلمة — اضغط ⏹ إنهاء لحسابها في التقرير.';
      if (!storeOk) text = 'تعذر حفظ الجلسات على الجهاز (' + storeErr + ') — الجلسة محفوظة داخل التطبيق.';
      try {
        var w = curWord();
        if (w && w.t) text = 'عندك جلسة متوقفة عند كلمة «' + w.t + '» — ' + wHere(w) + ' — اضغط ⏹ إنهاء لحسابها في التقرير.';
      } catch (e) {}
      if (!el) {
        el = document.createElement('p');
        el.id = 'fcPausedHint';
        el.className = 'small';
        el.style.cssText = 'margin:10px 2px 0;padding:9px 12px;border-radius:10px;background:#fff8e1;' +
          'color:#5a4300;border:1px solid #e6d7a6;line-height:1.5';
        sec.insertBefore(el, sec.firstChild);
      }
      if (el.textContent !== text) el.textContent = text;
      el.style.cssText = 'margin:10px 2px 0;padding:9px 12px;border-radius:10px;background:#fff8e1;' +
        'color:#5a4300;border:1px solid #e6d7a6;line-height:1.5';
      el.style.display = 'block';
    } catch (e) {}
  }
  /* one plain line he can read out if a report ever looks empty again */
  function diagLine() {
    try {
      var card = document.getElementById('verCard');
      if (!card) return;
      var el = document.getElementById('fcDiag');
      var n = 0;
      try { n = (JSON.parse(localStorage.getItem('tas16_history') || '[]') || []).length; } catch (e) { n = -1; }
      var text = 'التخزين: ' + (storeOk ? 'يعمل' : 'لا يعمل (' + storeErr + ')') +
        ' · العنوان: ' + location.host + ' · الجلسات المحفوظة: ' + n +
        ' · آخر إرسال: ' + (Object.keys(lastSent).length ? 'تم' : 'لا شيء بعد');
      if (!el) {
        el = document.createElement('div');
        el.id = 'fcDiag';
        el.className = 'setrow';
        el.style.cssText = 'flex-wrap:wrap;gap:4px';
        card.appendChild(el);
      }
      if (el.textContent !== text) el.textContent = text;
    } catch (e) {}
  }
  function tick() { ensureRow(); reportHint(); diagLine(); storeMirror(); }
  setInterval(tick, 900);
  if (document.readyState !== 'loading') tick();
  else document.addEventListener('DOMContentLoaded', tick);

  /* ---------------- fft + mel ---------------- */
  function fft(re, im) {
    var n = re.length;
    for (var i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (var i2 = 0; i2 < n; i2 += len) {
        var cr = 1, ci = 0;
        for (var k = 0; k < len / 2; k++) {
          var ur = re[i2 + k], ui = im[i2 + k];
          var vr = re[i2 + k + len / 2] * cr - im[i2 + k + len / 2] * ci;
          var vi = re[i2 + k + len / 2] * ci + im[i2 + k + len / 2] * cr;
          re[i2 + k] = ur + vr; im[i2 + k] = ui + vi;
          re[i2 + k + len / 2] = ur - vr; im[i2 + k + len / 2] = ui - vi;
          var ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
  }
  function melOf(x) {
    var N = 512, HOP = 160, WL = 400, NM = 80;
    var y = new Float32Array(x.length); y[0] = x[0];
    for (var i = 1; i < x.length; i++) y[i] = x[i] - 0.97 * x[i - 1];
    var pad = 256, len = y.length + 2 * pad, xp = new Float32Array(len);
    xp.set(y, pad);
    var frames = Math.max(1, 1 + Math.floor((len - N) / HOP));
    var out = new Float32Array(frames * NM);
    var re = new Float32Array(N), im = new Float32Array(N);
    for (var f = 0; f < frames; f++) {
      var base = f * HOP; re.fill(0); im.fill(0);
      for (var k = 0; k < WL; k++) re[k] = xp[base + k] * WIN[k];
      fft(re, im);
      for (var m = 0; m < NM; m++) {
        var s = 0, row = m * 257;
        for (var k2 = 0; k2 < 257; k2++) { var p = re[k2] * re[k2] + im[k2] * im[k2]; s += FB[row + k2] * p; }
        out[f * NM + m] = Math.log(s + 5.960464477539063e-8);
      }
    }
    for (var m2 = 0; m2 < NM; m2++) {
      var s1 = 0, s2 = 0;
      for (var f2 = 0; f2 < frames; f2++) { var v = out[f2 * NM + m2]; s1 += v; s2 += v * v; }
      var mu = s1 / frames, sd = Math.sqrt(Math.max(0, s2 / frames - mu * mu));
      for (var f3 = 0; f3 < frames; f3++) out[f3 * NM + m2] = (out[f3 * NM + m2] - mu) / (sd + 1e-5);
    }
    // model wants [1, 80, T]: transpose from [T, 80]
    var tr = new Float32Array(NM * frames);
    for (var f4 = 0; f4 < frames; f4++) for (var m4 = 0; m4 < NM; m4++) tr[m4 * frames + f4] = out[f4 * NM + m4];
    return { out: tr, frames: frames };
  }
  function ctc(enc) {
    var T = enc.length / 512, blank = TOK.length, res = [], prev = -1;
    for (var t = 0; t < T; t++) {
      var best = -1, bv = -Infinity;
      for (var c = 0; c < blank + 1; c++) {
        var s = B[c], wr = c * 512;
        for (var k = 0; k < 512; k++) s += enc[k * T + t] * W[wr + k];
        if (s > bv) { bv = s; best = c; }
      }
      if (best !== prev && best !== blank && TOK[best] !== '<unk>') res.push(TOK[best]);
      prev = best;
    }
    return res.join('').replace(/\u2581/g, ' ').trim();
  }

  /* ---------------- state + indicators ---------------- */
  function note(s) { try { if (window.__tasmeeSR && window.__tasmeeSR.status) window.__tasmeeSR.status(s); } catch (e) {} }
  function fail(why) {
    state.failed = why; state.loading = false;
    try { window.flutter_inappwebview.callHandler('fcFailed', { why: why }); } catch (e) {}
  }

  /* a small pill the page does not have: he must see that the mic is open, and when it is
     deliberately closed while the shaikh's clip plays */
  var pillEl = null, pillText = '';
  function pill(show, text) {
    try {
      if (!show) { if (pillEl) { pillEl.style.display = 'none'; } return; }
      if (!pillEl) {
        pillEl = document.createElement('div');
        pillEl.id = 'fcPill';
        pillEl.style.cssText = 'position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:70;' +
          'background:#1f3a63;color:#fff;border-radius:999px;padding:6px 14px;font-size:calc(14px*var(--fs,1));' +
          'box-shadow:0 2px 8px #0004;direction:rtl;white-space:nowrap;pointer-events:none;font-family:inherit';
        document.body.appendChild(pillEl);
      }
      if (text !== pillText) { pillEl.textContent = text; pillText = text; }
      pillEl.style.display = 'block';
    } catch (e) {}
  }

  /* ---------------- model ---------------- */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('script ' + src)); };
      document.head.appendChild(s);
    });
  }
  async function ensureOrt() {
    if (window.ort) return;
    await loadScript(SRV + '/engine/ort.min.js');
    if (!window.ort) throw new Error('ort missing');
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.wasmPaths = SRV + '/engine/';
    ort.env.logLevel = 'error';
  }
  async function ensureAssets() {
    if (TOK) return;
    var r = await Promise.all([
      fetch(SRV + '/engine/tokens.json'), fetch(SRV + '/engine/fb.bin'),
      fetch(SRV + '/engine/win.bin'), fetch(SRV + '/engine/ctc_w.bin'), fetch(SRV + '/engine/ctc_b.bin')
    ]);
    TOK = await r[0].json();
    FB = new Float32Array(await r[1].arrayBuffer());
    WIN = new Float32Array(await r[2].arrayBuffer());
    W = new Float32Array(await r[3].arrayBuffer());
    B = new Float32Array(await r[4].arrayBuffer());
  }
  async function ensureSession() {
    if (state.session) return;
    if (state.loading) { while (state.loading) await new Promise(function (r) { setTimeout(r, 150); }); if (state.session) return; }
    state.loading = true;
    try {
      note('fc-loading-model');
      if (state.running) pill(true, '⏳ تجهيز النموذج…');
      await ensureOrt();
      await ensureAssets();
      var t0 = Date.now();
      var resp = await fetch(SRV + '/engine/model.onnx');
      if (!resp.ok) throw new Error('model http ' + resp.status);
      var buf = await resp.arrayBuffer();
      state.session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
      state.ready = true;
      note('fc-ready:' + (Date.now() - t0) + 'ms');
      /* one throwaway run so the first real window does not pay for kernel set-up */
      try {
        var pad = new Float32Array(SAMPLE_RATE);
        await decodeText(pad);
        note('fc-warmed');
      } catch (e) {}
    } catch (e) {
      state.loading = false;
      fail(String(e && e.message ? e.message : e));
      throw e;
    }
    state.loading = false;
  }

  /* ---------------- audio buffer ---------------- */
  function clearBuf() { state.buf = []; state.bufLen = 0; }
  function pushFloat(arr) {
    if (!arr.length) return;
    state.buf.push(arr); state.bufLen += arr.length;
  }
  function totalSec() { return state.bufLen / SAMPLE_RATE; }
  function tail(seconds) {
    var want = Math.min(state.bufLen, Math.round(seconds * SAMPLE_RATE));
    var out = new Float32Array(want), need = want, idx = state.buf.length - 1;
    while (need > 0 && idx >= 0) {
      var ch = state.buf[idx], take = Math.min(need, ch.length);
      out.set(ch.subarray(ch.length - take), need - take);
      need -= take; idx--;
    }
    return out;
  }
  function oldest(samples) {
    var out = new Float32Array(samples), off = 0, i = 0;
    while (off < samples && i < state.buf.length) {
      var ch = state.buf[i], take = Math.min(samples - off, ch.length);
      out.set(ch.subarray(0, take), off); off += take; i++;
    }
    return off === samples ? out : out.subarray(0, off);
  }
  function dropOldest(samples) {
    var left = samples;
    while (left > 0 && state.buf.length) {
      var ch = state.buf[0];
      if (ch.length <= left) { state.buf.shift(); left -= ch.length; state.bufLen -= ch.length; }
      else { state.buf[0] = ch.subarray(left); state.bufLen -= left; left = 0; }
    }
  }
  function rmsDb(x) {
    var s = 0;
    for (var i = 0; i < x.length; i++) s += x[i] * x[i];
    return 20 * Math.log10(Math.sqrt(s / Math.max(1, x.length)) + 1e-9);
  }

  /* ---------------- echo gate ----------------
     The shaikh's clip comes out of the phone's own speaker and lands in the microphone.
     While any clip is playing the mic is closed, and 600 ms after it ends the buffer is
     thrown away, so a word he did not say can never reach the transcript. */
  function clipPlaying() {
    try {
      var b = document.getElementById('stopaud');
      if (b && b.style && b.style.display && b.style.display !== 'none') return true;
    } catch (e) {}
    try {
      var as = document.getElementsByTagName('audio');
      for (var i = 0; i < as.length; i++) { if (!as[i].paused && !as[i].ended) return true; }
    } catch (e) {}
    return false;
  }
  function gateCheck() {
    var playing = clipPlaying();
    if (playing && !state.gated) {
      state.gated = true;
      state.committed = state.lastText;   // keep what he already earned, drop the audio
      clearBuf();
      note('clip-playing:mic-gated');
      if (state.running) pill(true, '⏸ الشيخ يتلو — الميكروفون متوقف');
    } else if (!playing && state.gated) {
      state.gated = false;
      state.gateUntil = Date.now() + 600;
      clearBuf();
      note('clip-ended:mic-open');
      if (state.running) pill(true, '🎤 يسمعك الآن');
    }
  }

  /* ---------------- decode ---------------- */
  async function decodeText(x) {
    var m = melOf(x);
    var mel = new ort.Tensor('float32', m.out, [1, 80, m.frames]);
    var len = new ort.Tensor('int64', BigInt64Array.from([BigInt(m.frames)]), [1]);
    var res = await state.session.run({ mel: mel, length: len });
    var out = res.enc || res[Object.keys(res)[0]];
    return ctc(out.data);
  }

  async function decodeOnce(gen) {
    if (!state.ready || gen !== state.gen) return;
    var t0 = Date.now();
    /* Never cut the utterance mid-way: a fragment makes the model invent words. The whole
       segment is decoded, and when it grows past the cap it is closed as a final result and
       the next one starts clean — that is how the recognizer he already trusts behaves. */
    var x = tail(CAP_SECONDS);
    var need = state.lastText ? MIN_SECONDS : FIRST_SECONDS;
    if (x.length < need * SAMPLE_RATE) return;
    var text = await decodeText(x);
    if (gen !== state.gen) return;   // a new session started: this result belongs to the old one
    var full = (state.committed + ' ' + text).trim();
    state.lastMs = Date.now() - t0;
    var closeSegment = state.bufLen >= CAP_SECONDS * SAMPLE_RATE;
    if (!full) return;
    if (closeSegment) {
      state.committed = ''; state.cand = null; state.candN = 0;
      state.lastText = ''; state.emitted = ''; state.prevFull = '';
      clearBuf();
      if (window.__tasmeeSR) window.__tasmeeSR.final([{ t: full, c: 1 }]);
      note('fc-segment-final:' + state.lastMs + 'ms');
      return;
    }
    /* Only words that two consecutive decodes agree on go to the page. The tail of a growing
       window is where the model guesses, and one guessed word is read as a mistake — which
       starts the shaikh's clip. The first decode holds its last word back. */
    var prev = state.prevFull || '';
    state.prevFull = full;
    var emit;
    if (!prev) {
      var toks = full.split(' ');
      emit = toks.length > 1 ? toks.slice(0, -1).join(' ') : full;
    } else {
      var pw = prev.split(' '), cw = full.split(' '), n = 0;
      while (n < pw.length && n < cw.length && pw[n] === cw[n]) n++;
      emit = cw.slice(0, n).join(' ');
    }
    if (!emit) return;              // a correction that has not settled yet: say nothing
    if (emit !== state.emitted) {
      /* Only hand the page text it can trust: an extension of what he already has, or a
         correction that survived two decodes in a row. A single noisy window must never be
         read as a wrong word, because that starts the shaikh's clip. */
      var accept = !state.emitted || emit.indexOf(state.emitted) === 0;
      if (!accept) {
        if (state.cand === emit) state.candN = (state.candN || 1) + 1;
        else { state.cand = emit; state.candN = 1; }
        if (state.candN >= 2) accept = true;
      }
      if (accept) {
        state.cand = null; state.candN = 0;
        state.emitted = emit;
        state.lastText = full;
        if (!state.firstPartialAt) state.firstPartialAt = Date.now();
        if (window.__tasmeeSR) window.__tasmeeSR.partial([{ t: emit, c: 1 }]);
      }
    }
  }

  function loop() {
    if (!state.running) return;
    var stride = state.lastMs ? Math.max(650, Math.round(state.lastMs * 1.15)) : 400;
    state.timer = setTimeout(async function () {
      if (!state.running) return;
      gateCheck();
      if (!state.decoding && state.ready && !state.gated && Date.now() > (state.gateUntil || 0) && totalSec() >= MIN_SECONDS) {
        var gen = state.gen;
        state.decoding = true;
        try { await decodeOnce(gen); } catch (e) { note('fc-decode-err:' + (e && e.message ? e.message : e)); }
        state.decoding = false;
      }
      loop();
    }, stride);
  }

  /* ---------------- public API ---------------- */
  window.__fcEngine = {
    enabled: function () { return engineChoice() === 'fc'; },
    /* called when the app opens, so the 132 MB model is ready before he taps the mic */
    warm: function () {
      if (!this.enabled()) return;
      ensureSession().then(function () { note('fc-warm-done'); }).catch(function () {});
    },
    begin: function () {
      state.gen++;
      state.buf = []; state.bufLen = 0; state.committed = ''; state.lastText = '';
      state.lastMs = 0; state.firstPartialAt = 0; state.gated = false; state.gateUntil = 0;
      state.cand = null; state.candN = 0; state.emitted = ''; state.prevFull = '';
      state.running = true;
      pill(true, state.ready ? '🎤 يسمعك الآن' : '⏳ تجهيز النموذج…');
      var gen = state.gen;
      ensureSession().then(function () {
        if (state.running && gen === state.gen) { pill(true, '🎤 يسمعك الآن'); loop(); }
      }).catch(function () {});
    },
    /* stopping never waits for a decode: a late result from a finished session used to land
       in the next one, which is what made the resume path confused */
    end: function () {
      state.running = false;
      state.gen++;
      if (state.timer) { clearTimeout(state.timer); state.timer = null; }
      pill(false);
      if (window.__tasmeeSR) window.__tasmeeSR.segEnd();
    },
    state: function () {
      return {
        ready: state.ready, failed: state.failed, sec: +totalSec().toFixed(2),
        lastMs: state.lastMs, winSec: +state.winSec.toFixed(1), gated: !!state.gated,
        text: state.lastText, gen: state.gen
      };
    }
  };

  window.__fcPush = function (b64) {
    try {
      if (!state.running) return;
      gateCheck();
      if (state.gated || Date.now() <= (state.gateUntil || 0)) return;   // never take our own audio
      var bin = atob(b64), n = bin.length >> 1, arr = new Float32Array(n), dv = new DataView(new ArrayBuffer(2));
      for (var i = 0; i < n; i++) {
        dv.setUint8(0, bin.charCodeAt(i * 2)); dv.setUint8(1, bin.charCodeAt(i * 2 + 1));
        arr[i] = dv.getInt16(0, true) / 32768;
      }
      pushFloat(arr);
      if (window.__tasmeeSR && window.__tasmeeSR.level) window.__tasmeeSR.level(Math.round(rmsDb(arr)));
    } catch (e) {}
  };
})();
