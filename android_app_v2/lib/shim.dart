// JS that replaces webkitSpeechRecognition inside the app with a bridge to
// Android's native recognizer (speech_to_text). Injected at document start.
const String speechShimJs = r'''
(function(){
  if (window.__tasmeeShim) return;
  window.__tasmeeShim = true;
  function call(name, arg){
    try { return window.flutter_inappwebview.callHandler(name, arg); } catch(e) { return null; }
  }
  var cur = null;
  function mkResult(alts, isFinal){
    /* isFinal must sit on each result item as well as on the list: the page reads
       item.isFinal, and a list-level flag alone made every result look interim,
       so the pointer never committed and words only ever flashed as tentative */
    var r = alts.map(function(a){ return {transcript: a.t, confidence: a.c, isFinal: isFinal}; });
    r.isFinal = isFinal;
    r.item = function(i){ return r[i]; };
    return r;
  }
  function SR(){
    this.lang = 'ar-SA'; this.continuous = false; this.interimResults = false;
    this.maxAlternatives = 1;
    this.onresult = null; this.onend = null; this.onerror = null;
    this.onstart = null; this.onaudiostart = null;
    this._active = false; this._finals = []; this._partial = null;
  }
  SR.prototype.start = function(){
    if (this._active) throw new Error('InvalidStateError');
    this._active = true; this._started = false; this._finals = []; this._partial = null; cur = this;
    /* v2: the page may run on the bundled Quran model instead of Android's recognizer.
       The choice is made here, once per session, so a change in إعدادات can never cut
       an ayah in half: it applies the next time he starts listening. */
    this._engine = (window.__fcEngine && window.__fcEngine.enabled()) ? 'fc' : 'stt';
    call('srStart', {lang: this.lang, engine: this._engine});
    /* the page must not be told we are listening until the native recognizer really is:
       a local onstart here is what let the app say «يسمعك الآن» while Android heard nothing */
    var self = this;
    setTimeout(function(){
      if (self._active && !self._started) {
        window.__tasmeeSR.error('start-timeout');
      }
    }, 4000);
  };
  SR.prototype.stop = function(){ this._close(false); };
  SR.prototype.abort = function(){ this._close(false); };
  SR.prototype._close = function(fireEnd){
    if (!this._active) return;
    this._active = false; if (cur === this) cur = null;
    call('srStop', {engine: this._engine || 'stt'});
    if (fireEnd && this.onend) try { this.onend({}); } catch(e){}
  };
  SR.prototype._emit = function(){
    if (!this.onresult) return;
    var list = this._finals.slice();
    if (this._partial) list.push(this._partial);
    list.item = function(i){ return list[i]; };
    var idx = Math.max(0, list.length - 1);
    try { this.onresult({resultIndex: idx, results: list}); } catch(e){}
  };
  window.__tasmeeNative = {status:'', error:'', note:'', at:0};
  function nativeNote(kind, val){
    window.__tasmeeNative.status = kind;
    window.__tasmeeNative.note = kind + (val ? ': ' + val : '');
    window.__tasmeeNative.at = Date.now();
    try { if (window.__tasmeeNativeNote) window.__tasmeeNativeNote(window.__tasmeeNative.note); } catch(e){}
  }
  window.__tasmeeSR = {
    started: function(){
      if (!cur) return;
      cur._started = true; nativeNote('listening');
      if (cur.onstart) try { cur.onstart({}) } catch(e){}
    },
    status: function(name){
      nativeNote('status', name);
    },
    nativeError: function(code){
      window.__tasmeeNative.error = code; nativeNote('error', code);
      /* sticky: the next 'listening' overwrites the note, so the raw native code also
         goes to its own row that nothing else touches */
      try { if (window.__tasmeeErrNote) window.__tasmeeErrNote(code); } catch(e){}
    },
    level: function(db){
      window.__tasmeeLvl = db;
      try { if (window.__tasmeeLvlNote) window.__tasmeeLvlNote(db); } catch(e){}
    },
    locale: function(info){
      window.__tasmeeLocale = info;
      try { if (window.__tasmeeLocaleNote) window.__tasmeeLocaleNote(info); } catch(e){}
    },
    /* the app left the screen: Android takes the microphone from a background app, so the page
       must know its recognizer was stopped on purpose and re-arm it when the app comes back */
    shellPaused: function(){
      nativeNote('paused');
      if (cur) { cur._active = false; cur = null; }
    },
    shellResumed: function(){
      nativeNote('resumed');
      try { if (window.__tasmeeShellResumed) window.__tasmeeShellResumed(); } catch(e){}
    },
    stalled: function(){
      nativeNote('stalled');
      try { if (window.__tasmeeStalled) window.__tasmeeStalled(); } catch(e){}
    },
    partial: function(alts){
      if (!cur) return;
      cur._partial = mkResult(alts, false); cur._emit();
    },
    final: function(alts){
      if (!cur) return;
      cur._partial = null; cur._finals.push(mkResult(alts, true)); cur._emit();
    },
    segEnd: function(){
      // native session ended with no final result: keep what was heard
      if (!cur) return;
      if (cur._partial) {
        var p = cur._partial; p.isFinal = true;
        cur._finals.push(p); cur._partial = null; cur._emit();
      }
    },
    error: function(code){
      if (!cur) return;
      var c = cur; c._active = false; cur = null;
      if (c.onerror) try { c.onerror({error: code}); } catch(e){}
      if (c.onend) try { c.onend({}); } catch(e){}
    }
  };
  window.SpeechRecognition = SR;
  window.webkitSpeechRecognition = SR;
  window.__tasmeeApp = true;
})();
''';
