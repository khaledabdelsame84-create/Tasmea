/* نسخة ٢ — محرّك التعرف القرآني داخل الصفحة.
   النموذج (132 ميجا) مرفق داخل التطبيق ويُقدَّم من خادم داخلي على 127.0.0.1،
   والصوت يصل من الغلاف (record) كـ PCM 16kHz عبر __fcPush.
   الكود الرقمي (mel + CTC) هو نفسه الذي تحقق منه على تلاوة الأنعام ٦:١. */
(function () {
  'use strict';
  if (window.__fcEngine) return;
  var SRV = '';
  var KEY = 'tasmee_engine';
  var SAMPLE_RATE = 16000;
  var CAP_SECONDS = 12;          // أطول نافذة يعاد فكّها (ثانية)
  var MIN_SECONDS = 0.8;         // أقل صوت يستحق فكًّا
  var state = {
    ort: null, session: null, ready: false, loading: false, failed: '',
    buf: [], bufLen: 0, committed: '', lastText: '', running: false,
    decoding: false, lastMs: 0, timer: null, firstPartialAt: 0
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
  setInterval(ensureRow, 900);
  if (document.readyState !== 'loading') ensureRow();
  else document.addEventListener('DOMContentLoaded', ensureRow);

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

  /* ---------------- model ---------------- */
  function note(s) { try { if (window.__tasmeeSR && window.__tasmeeSR.status) window.__tasmeeSR.status(s); } catch (e) {} }
  function fail(why) {
    state.failed = why; state.loading = false;
    try { window.flutter_inappwebview.callHandler('fcFailed', { why: why }); } catch (e) {}
  }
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
    if (state.loading) { while (state.loading) await new Promise(function (r) { setTimeout(r, 150); }); return; }
    state.loading = true;
    try {
      note('fc-loading-model');
      await ensureOrt();
      await ensureAssets();
      var t0 = Date.now();
      var resp = await fetch(SRV + '/engine/model.onnx');
      if (!resp.ok) throw new Error('model http ' + resp.status);
      var buf = await resp.arrayBuffer();
      note('fc-model-bytes:' + buf.byteLength);
      state.session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
      state.ready = true;
      note('fc-ready:' + (Date.now() - t0) + 'ms');
    } catch (e) {
      state.loading = false;
      fail(String(e && e.message ? e.message : e));
      throw e;
    }
    state.loading = false;
  }

  /* ---------------- audio buffer ---------------- */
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
    var r = Math.sqrt(s / Math.max(1, x.length));
    return 20 * Math.log10(r + 1e-9);
  }

  async function decodeText(x) {
    var m = melOf(x);
    var mel = new ort.Tensor('float32', m.out, [1, 80, m.frames]);
    var len = new ort.Tensor('int64', BigInt64Array.from([BigInt(m.frames)]), [1]);
    var res = await state.session.run({ mel: mel, length: len });
    var out = res.enc || res[Object.keys(res)[0]];
    return ctc(out.data);
  }

  async function decodeOnce(isFinal) {
    if (!state.ready) return;
    var t0 = Date.now();
    // keep the window bounded: commit what falls out of it, once
    if (state.bufLen > CAP_SECONDS * SAMPLE_RATE) {
      var drop = state.bufLen - CAP_SECONDS * SAMPLE_RATE;
      var oldPart = oldest(drop);
      dropOldest(drop);
      try {
        var oldText = await decodeText(oldPart);
        if (oldText) state.committed = (state.committed + ' ' + oldText).trim();
      } catch (e) {}
    }
    var x = tail(CAP_SECONDS);
    if (x.length < MIN_SECONDS * SAMPLE_RATE && !isFinal) return;
    var text = await decodeText(x);
    var full = (state.committed + ' ' + text).trim();
    state.lastMs = Date.now() - t0;
    if (full && full !== state.lastText) {
      state.lastText = full;
      if (isFinal) {
        if (window.__tasmeeSR) window.__tasmeeSR.final([{ t: full, c: 1 }]);
      } else {
        if (!state.firstPartialAt) state.firstPartialAt = Date.now();
        if (window.__tasmeeSR) window.__tasmeeSR.partial([{ t: full, c: 1 }]);
      }
    } else if (isFinal && window.__tasmeeSR) {
      if (full) window.__tasmeeSR.final([{ t: full, c: 1 }]);
      else window.__tasmeeSR.segEnd();
    }
  }

  function loop() {
    if (!state.running) return;
    var stride = Math.max(1200, Math.round(state.lastMs * 1.2));
    state.timer = setTimeout(async function () {
      if (!state.running) return;
      if (!state.decoding && state.ready && totalSec() >= MIN_SECONDS) {
        state.decoding = true;
        try { await decodeOnce(false); } catch (e) { note('fc-decode-err:' + (e && e.message ? e.message : e)); }
        state.decoding = false;
      }
      loop();
    }, stride);
  }

  /* ---------------- public API ---------------- */
  window.__fcEngine = {
    enabled: function () { return engineChoice() === 'fc'; },
    begin: function () {
      state.buf = []; state.bufLen = 0; state.committed = ''; state.lastText = '';
      state.lastMs = 0; state.firstPartialAt = 0; state.running = true;
      ensureSession().then(function () { if (state.running) loop(); }).catch(function () {});
    },
    end: function () {
      state.running = false;
      if (state.timer) { clearTimeout(state.timer); state.timer = null; }
      var self = this;
      (async function () {
        try {
          if (state.ready && totalSec() >= 0.3) await decodeOnce(true);
          else if (window.__tasmeeSR) window.__tasmeeSR.segEnd();
        } catch (e) {
          if (window.__tasmeeSR) window.__tasmeeSR.segEnd();
        }
      })();
    },
    state: function () {
      return { ready: state.ready, failed: state.failed, sec: +totalSec().toFixed(2), lastMs: state.lastMs, text: state.lastText };
    }
  };
  window.__fcPush = function (b64) {
    try {
      var bin = atob(b64), n = bin.length >> 1, arr = new Float32Array(n), dv = new DataView(new ArrayBuffer(2));
      for (var i = 0; i < n; i++) {
        dv.setUint8(0, bin.charCodeAt(i * 2)); dv.setUint8(1, bin.charCodeAt(i * 2 + 1));
        arr[i] = dv.getInt16(0, true) / 32768;
      }
      pushFloat(arr);
      var db = rmsDb(arr);
      if (window.__tasmeeSR && window.__tasmeeSR.level) window.__tasmeeSR.level(Math.round(db));
    } catch (e) {}
  };
})();
