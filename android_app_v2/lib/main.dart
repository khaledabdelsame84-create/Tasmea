import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';
import 'package:speech_to_text/speech_recognition_error.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'shim.dart';

/// نسخة ٢: نفس الصفحة، لكن الصفحة تُخدَم من داخل التطبيق (assets) لا من الموقع،
/// والنموذج القرآني (132 ميجا) مرفق داخل الـAPK. المحرّك الحالي باقٍ كمفتاح بديل.
const String kBuild = String.fromEnvironment('APP_BUILD', defaultValue: '');
final String kShellVer = kBuild.isEmpty ? '2.0.14' : '2.0.14 ($kBuild)';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  /* القراءة بالوضع الأفقي: التطبيق يدور مع الهاتف (كان مقفولًا على الوضع الرأسي) */
  SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
  ]);
  runApp(const TasmeeV2App());
}

class TasmeeV2App extends StatelessWidget {
  const TasmeeV2App({super.key});
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'تسميع - نسخة ٢',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorSchemeSeed: const Color(0xFF1F3A63),
        scaffoldBackgroundColor: const Color(0xFFEEF2F8),
      ),
      home: const TasmeeV2Page(),
    );
  }
}

class TasmeeV2Page extends StatefulWidget {
  const TasmeeV2Page({super.key});
  @override
  State<TasmeeV2Page> createState() => _TasmeeV2PageState();
}

class _TasmeeV2PageState extends State<TasmeeV2Page> with WidgetsBindingObserver {
  InAppWebViewController? _web;
  HttpServer? _server;
  int _port = 0;
  String _bootError = '';

  // current-recognizer path (Android speech service) — unchanged from the shipped app
  final SpeechToText _stt = SpeechToText();
  bool _sttReady = false;
  bool _wanted = false;
  bool _listening = false;
  String _lang = 'ar-SA';
  String? _localeId;
  List<String> _arabicLocales = [];
  Timer? _restartTimer;
  int _failStreak = 0;
  int _emptyStreak = 0;
  bool _started = false;
  int _tries = 0;
  String _lastError = '';
  String _note = '';

  // new-recognizer path (bundled FastConformer in the page)
  final AudioRecorder _rec = AudioRecorder();
  StreamSubscription<Uint8List>? _pcmSub;
  Timer? _pcmTimer;
  final BytesBuilder _pcm = BytesBuilder(copy: false);
  String _engine = 'stt';
  bool _fcRunning = false;
  /// A copy of the page's own storage, kept by the app so a session report can never be
  /// orphaned by the address the page happens to be served on.
  String _storeDir = '';
  String _storeJs = '';
  final Map<String, String> _storePending = {};
  Timer? _storeTimer;
  /// Audio start/stop are serialized: the page kills and re-opens the recognizer on every
  /// jump-back, and starting a stream while the previous one was still closing is what made
  /// the resume path fail with 'audio-capture'.
  Future<void> _audioChain = Future<void>.value();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WakelockPlus.enable();
    _boot();
  }

  /* الخلفية: أندرويد يسحب الميكروفون من التطبيق الذي ليس على الشاشة */
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _js('window.__tasmeeSR&&__tasmeeSR.shellResumed()');
      return;
    }
    _wanted = false;
    _restartTimer?.cancel();
    _listening = false;
    try { _stt.cancel(); } catch (_) {}
    _js('window.__tasmeeSR&&__tasmeeSR.shellPaused()');
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    WakelockPlus.disable();
    _restartTimer?.cancel();
    _pcmTimer?.cancel();
    _pcmSub?.cancel();
    _server?.close(force: true);
    _rec.dispose();
    super.dispose();
  }

  /// The page's address is its storage identity: settings, the session in progress, the
  /// report history and the downloaded audio all live under this origin. A random port per
  /// launch (the first version) gave him a fresh, empty app every time the phone closed the
  /// app in the background — a finished session could not be found in the report afterwards.
  /// So the port is fixed, with a short list of fallbacks.
  static const List<int> _preferredPorts = [8765, 8766, 8767, 8768];

  Future<void> _boot() async {
    await _loadStore();
    for (final port in [..._preferredPorts, 0]) {
      try {
        final s = await HttpServer.bind(InternetAddress.loopbackIPv4, port);
        _server = s;
        _port = s.port;
        s.listen(_serve);
        if (mounted) setState(() {});
        return;
      } catch (_) {
        continue;
      }
    }
    setState(() => _bootError = 'تعذر تشغيل الصفحة الداخلية');
  }

  // ---------------- page storage backup ----------------
  Future<void> _loadStore() async {
    try {
      final dir = await getApplicationSupportDirectory();
      _storeDir = dir.path;
    } catch (_) {
      _storeDir = '${Directory.systemTemp.path}/tasmee_v2';
    }
    try {
      final f = File('$_storeDir/store.json');
      if (await f.exists()) {
        final txt = await f.readAsString();
        final m = jsonDecode(txt);
        if (m is Map && m.isNotEmpty) {
          _storeJs = 'window.__tasmeaStore=' + jsonEncode(m) + ';';
        }
      }
    } catch (_) {}
  }

  void _onStoreSave(String k, String v) {
    if (k.isEmpty || v.isEmpty) return;
    _storePending[k] = v;
    _storeTimer?.cancel();
    _storeTimer = Timer(const Duration(milliseconds: 700), _flushStore);
  }

  Future<void> _flushStore() async {
    if (_storePending.isEmpty) return;
    try {
      final f = File('$_storeDir/store.json');
      Map<String, dynamic> cur = {};
      try {
        if (await f.exists()) {
          final m = jsonDecode(await f.readAsString());
          if (m is Map) cur = Map<String, dynamic>.from(m);
        }
      } catch (_) {}
      cur.addAll(_storePending);
      _storePending.clear();
      await f.writeAsString(jsonEncode(cur), flush: true);
    } catch (_) {}
  }

  // ---------------- local page server ----------------
  static const Map<String, String> _mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.onnx': 'application/octet-stream',
    '.bin': 'application/octet-stream',
    '.png': 'image/png',
  };

  Future<void> _serve(HttpRequest req) async {
    final res = req.response;
    res.headers.set('Access-Control-Allow-Origin', '*');
    res.headers.set('Cache-Control', 'no-store');
    try {
      var path = req.uri.path;
      if (path == '/' || path.isEmpty) path = '/index.html';

      if (path == '/shim.js') {
        final body = utf8.encode(speechShimJs);
        res.headers.contentType = ContentType.parse(_mime['.js']!);
        res.contentLength = body.length;
        res.add(body);
        await res.close();
        return;
      }

      if (path == '/index.html') {
        final raw = await rootBundle.loadString('assets/index.html');
        final patched = raw.replaceFirst(
          '<head>',
          '<head>\n<script src="/shim.js"></script>\n<script src="/engine/fc.js"></script>',
        );
        final body = utf8.encode(patched);
        res.headers.contentType = ContentType.parse(_mime['.html']!);
        res.contentLength = body.length;
        res.add(body);
        await res.close();
        return;
      }

      if (path == '/engine/model.onnx') {
        final f = await _ensureModel();
        final len = await f.length();
        res.headers.contentType = ContentType.binary;
        res.headers.set('Accept-Ranges', 'bytes');
        res.contentLength = len;
        await res.addStream(f.openRead());
        await res.close();
        return;
      }

      // everything else comes straight out of the bundled assets
      final assetPath = 'assets${path.startsWith('/') ? path : '/$path'}';
      final data = await rootBundle.load(assetPath);
      final bytes = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
      final dot = path.lastIndexOf('.');
      final ext = dot >= 0 ? path.substring(dot) : '';
      res.headers.contentType = ContentType.parse(_mime[ext] ?? 'application/octet-stream');
      res.contentLength = bytes.length;
      res.add(bytes);
      await res.close();
    } catch (e) {
      try {
        res.statusCode = 404;
        await res.close();
      } catch (_) {}
    }
  }

  /// The 132 MB model ships inside the APK; it is copied once to the app's cache
  /// so the page can stream it instead of holding it twice in memory.
  Future<File> _ensureModel() async {
    final dir = Directory('${Directory.systemTemp.path}/tasmee_v2');
    if (!await dir.exists()) await dir.create(recursive: true);
    final f = File('${dir.path}/model.onnx');
    if (await f.exists() && await f.length() > 100000000) return f;
    final data = await rootBundle.load('assets/engine/model.onnx');
    final bytes = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
    final tmp = File('${f.path}.part');
    final sink = tmp.openWrite();
    const chunk = 4 * 1024 * 1024;
    for (var i = 0; i < bytes.length; i += chunk) {
      final end = (i + chunk < bytes.length) ? i + chunk : bytes.length;
      sink.add(Uint8List.sublistView(bytes, i, end));
    }
    await sink.close();
    await tmp.rename(f.path);
    return f;
  }

  Future<void> _js(String code) async {
    try {
      await _web?.evaluateJavascript(source: code);
    } catch (_) {}
  }

  // ---------------- current recognizer (Android speech service) ----------------
  Future<bool> _ensureStt() async {
    if (_sttReady) return true;
    _sttReady = await _stt.initialize(onStatus: _onStatus, onError: _onError, debugLogging: false);
    return _sttReady;
  }

  Future<void> _pickLocale() async {
    final want = _lang.replaceAll('-', '_').toLowerCase();
    try {
      final locales = await _stt.locales();
      String norm(String s) => s.replaceAll('-', '_').toLowerCase();
      LocaleName? hit;
      for (final l in locales) {
        if (norm(l.localeId) == want) hit = l;
      }
      for (final pref in ['ar_sa', 'ar_eg']) {
        if (hit != null) break;
        for (final l in locales) {
          if (norm(l.localeId) == pref) hit = l;
        }
      }
      if (hit == null) {
        for (final l in locales) {
          if (norm(l.localeId).startsWith('ar')) {
            hit = l;
            break;
          }
        }
      }
      _localeId = hit?.localeId ?? _lang.replaceAll('-', '_');
      _arabicLocales = locales
          .map((l) => l.localeId)
          .where((id) => id.replaceAll('-', '_').toLowerCase().startsWith('ar'))
          .toList();
    } catch (_) {
      _localeId = _lang.replaceAll('-', '_');
    }
    _js('window.__tasmeeSR&&__tasmeeSR.locale(${jsonEncode({
          'chosen': _localeId,
          'count': _arabicLocales.length,
          'arabic': _arabicLocales.take(8).toList(),
        })})');
  }

  Future<void> _listenOnce() async {
    if (!_wanted) return;
    _tries++;
    if (_stt.isListening) {
      if (_listening) return;
      _note = 'cancel-stale';
      _js('window.__tasmeeSR&&__tasmeeSR.nativeNote("cancel-stale")');
      try { await _stt.cancel(); } catch (_) {}
      await Future<void>.delayed(const Duration(milliseconds: 150));
    }
    try {
      await _stt.listen(
        onResult: _onResult,
        onSoundLevelChange: _onLevel,
        localeId: _localeId,
        listenFor: const Duration(minutes: 5),
        pauseFor: const Duration(milliseconds: 8000),
        listenOptions: SpeechListenOptions(
          partialResults: true,
          cancelOnError: false,
          listenMode: ListenMode.dictation,
        ),
      );
      _listening = true;
      _note = 'listen';
    } catch (e) {
      _listening = false;
      _note = 'listen-threw';
      _js('window.__tasmeeSR&&__tasmeeSR.nativeNote(${jsonEncode('listen-threw: $e')})');
      _js('window.__tasmeeSR&&__tasmeeSR.nativeError("listen-threw")');
      _sttReady = false;
      try { await _ensureStt(); } catch (_) {}
      _scheduleRestart(500);
    }
  }

  void _scheduleRestart(int ms) {
    _restartTimer?.cancel();
    if (!_wanted) return;
    _restartTimer = Timer(Duration(milliseconds: ms), () {
      if (_wanted) _listenOnce();
    });
  }

  String _altsJson(SpeechRecognitionResult r) {
    final out = <Map<String, dynamic>>[];
    for (final a in r.alternates) {
      if (a.recognizedWords.trim().isEmpty) continue;
      out.add({'t': a.recognizedWords, 'c': a.confidence});
    }
    if (out.isEmpty && r.recognizedWords.trim().isNotEmpty) {
      out.add({'t': r.recognizedWords, 'c': r.confidence});
    }
    return jsonEncode(out);
  }

  void _onResult(SpeechRecognitionResult r) {
    if (!_wanted) return;
    final json = _altsJson(r);
    if (json == '[]') return;
    _failStreak = 0;
    _emptyStreak = 0;
    if (r.finalResult) {
      _js('window.__tasmeeSR&&__tasmeeSR.final($json)');
    } else {
      _js('window.__tasmeeSR&&__tasmeeSR.partial($json)');
    }
  }

  void _onLevel(double db) => _js('window.__tasmeeSR&&__tasmeeSR.level(${db.toStringAsFixed(1)})');

  void _onStatus(String status) {
    _js('window.__tasmeeSR&&__tasmeeSR.status(${jsonEncode(status)})');
    if (status == 'listening') {
      _listening = true;
      _started = true;
      _emptyStreak = 0;
      _js('window.__tasmeeSR&&__tasmeeSR.started()');
      return;
    }
    if (status == 'done' || status == 'notListening') {
      _listening = false;
      if (!_wanted) return;
      _js('window.__tasmeeSR&&__tasmeeSR.segEnd()');
      _emptyStreak++;
      if (_emptyStreak >= 6) {
        _wanted = false;
        _js('window.__tasmeeSR&&__tasmeeSR.stalled()');
        return;
      }
      _scheduleRestart(_backoffMs(_emptyStreak));
    }
  }

  int _backoffMs(int streak) {
    var ms = 150 * (1 << (streak - 1).clamp(0, 5));
    if (ms > 4000) ms = 4000;
    return ms;
  }

  void _onError(SpeechRecognitionError e) {
    _listening = false;
    final id = e.errorMsg;
    _js('window.__tasmeeSR&&__tasmeeSR.nativeError(${jsonEncode(id)})');
    if (!_wanted) return;
    if (id == 'error_no_match' || id == 'error_speech_timeout') {
      _js('window.__tasmeeSR&&__tasmeeSR.segEnd()');
      _emptyStreak++;
      if (_emptyStreak >= 6) {
        _wanted = false;
        _js('window.__tasmeeSR&&__tasmeeSR.stalled()');
        return;
      }
      _scheduleRestart(_backoffMs(_emptyStreak));
      return;
    }
    if (id == 'error_busy' || id == 'error_client') {
      _scheduleRestart(1200);
      return;
    }
    _failStreak++;
    String code = 'network';
    if (id == 'error_permission') code = 'not-allowed';
    if (id == 'error_audio') code = 'audio-capture';
    if (id == 'error_language_not_supported' || id == 'error_language_unavailable') {
      code = 'language-not-supported';
    }
    if (code == 'network' && _failStreak < 3) {
      _scheduleRestart(1500);
      return;
    }
    _wanted = false;
    _js('window.__tasmeeSR&&__tasmeeSR.error(${jsonEncode(code)})');
  }

  // ---------------- new recognizer (bundled model, runs in the page) ----------------
  Future<T> _serialized<T>(Future<T> Function() op) {
    final next = _audioChain.then((_) => op());
    _audioChain = next.then((_) {}, onError: (_) {});
    return next;
  }

  Future<void> _startFc() => _serialized(_startFcNow);

  Future<void> _startFcNow() async {
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        await _startFcAttempt();
        return;
      } catch (e) {
        if (attempt == 1) {
          _fcRunning = false;
          _js('window.__tasmeeSR&&__tasmeeSR.error("audio-capture")');
          return;
        }
        await Future<void>.delayed(const Duration(milliseconds: 250));
      }
    }
  }

  Future<void> _startFcAttempt() async {
    {
      if (!await _rec.hasPermission()) {
        _js('window.__tasmeeSR&&__tasmeeSR.error("not-allowed")');
        return;
      }
      final stream = await _rec.startStream(const RecordConfig(
        encoder: AudioEncoder.pcm16bits,
        sampleRate: 16000,
        numChannels: 1,
        autoGain: false,
        echoCancel: false,
        noiseSuppress: false,
      ));
      _fcRunning = true;
      _pcm.clear();
      _pcmSub = stream.listen((d) {
        _pcm.add(d);
        if (_pcm.length >= 1600) _flushPcm();
      });
      _pcmTimer = Timer.periodic(const Duration(milliseconds: 80), (_) => _flushPcm());
      _js('window.__fcEngine&&__fcEngine.begin()');
      _js('window.__tasmeeSR&&__tasmeeSR.started()');
    }
  }

  void _flushPcm() {
    if (_pcm.isEmpty) return;
    final bytes = _pcm.takeBytes();
    _js("window.__fcPush&&window.__fcPush('${base64Encode(bytes)}')");
  }

  Future<void> _stopFc() => _serialized(_stopFcNow);

  Future<void> _stopFcNow() async {
    if (!_fcRunning) return;
    _fcRunning = false;
    _pcmTimer?.cancel();
    _pcmTimer = null;
    await _pcmSub?.cancel();
    _pcmSub = null;
    _flushPcm();
    try {
      await _rec.stop();
    } catch (_) {}
    // the page decodes what is left, then closes the session itself
    _js('window.__fcEngine&&window.__fcEngine.end()');
  }

  // ---------------- JS -> Dart ----------------
  Future<void> _onStart(Map args) async {
    _lang = (args['lang'] ?? 'ar-SA').toString();
    _engine = (args['engine'] ?? 'stt').toString();
    _wanted = true;
    _failStreak = 0;
    _emptyStreak = 0;
    _started = false;
    if (_engine == 'fc') {
      await _startFc();
      return;
    }
    await _startStt();
  }

  Future<void> _startStt() async {
    _engine = 'stt';
    final ok = await _ensureStt();
    if (!ok) {
      _wanted = false;
      _note = 'initialize-failed';
      _js('window.__tasmeeSR&&__tasmeeSR.nativeNote("initialize-failed")');
      _js('window.__tasmeeSR&&__tasmeeSR.error("not-allowed")');
      return;
    }
    try {
      await _pickLocale().timeout(const Duration(seconds: 3));
    } catch (_) {
      _localeId = _lang.replaceAll('-', '_');
      _js('window.__tasmeeSR&&__tasmeeSR.nativeNote("locale-timeout")');
    }
    await _listenOnce();
  }

  Future<void> _onStop() async {
    _wanted = false;
    _restartTimer?.cancel();
    if (_fcRunning) {
      await _stopFc();
      return;
    }
    try {
      await _stt.cancel();
    } catch (_) {}
    _listening = false;
  }

  /// The bundled model could not run (out of memory, wasm refused, …). Keep him
  /// reciting on the recognizer he already trusts instead of failing the session.
  Future<void> _onFcFailed(String why) async {
    await _stopFc();
    _js('window.__tasmeeSR&&__tasmeeSR.status("fc-fallback: $why")');
    if (_wanted) await _startStt();
  }

  Future<void> _openInChrome(String url) async {
    try {
      final browser = ChromeSafariBrowser();
      await browser.open(url: WebUri(url));
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    if (_bootError.isNotEmpty) {
      return Scaffold(body: Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_bootError, textAlign: TextAlign.center))));
    }
    if (_port == 0) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final w = _web;
        if (w != null && await w.canGoBack()) {
          await w.goBack();
        } else {
          SystemNavigator.pop();
        }
      },
      child: Scaffold(
        body: SafeArea(
          child: InAppWebView(
            initialUrlRequest: URLRequest(url: WebUri('http://127.0.0.1:$_port/index.html')),
            initialSettings: InAppWebViewSettings(
              javaScriptEnabled: true,
              domStorageEnabled: true,
              databaseEnabled: true,
              mediaPlaybackRequiresUserGesture: false,
              allowsInlineMediaPlayback: true,
              mixedContentMode: MixedContentMode.MIXED_CONTENT_COMPATIBILITY_MODE,
              supportZoom: false,
              transparentBackground: false,
              useHybridComposition: true,
              allowFileAccessFromFileURLs: true,
              allowUniversalAccessFromFileURLs: true,
            ),
            initialUserScripts: UnmodifiableListView([
              if (_storeJs.isNotEmpty)
                UserScript(
                  source: _storeJs,
                  injectionTime: UserScriptInjectionTime.AT_DOCUMENT_START,
                ),
            ]),
            onWebViewCreated: (c) {
              _web = c;
              c.addJavaScriptHandler(
                handlerName: 'srStart',
                callback: (args) {
                  final m = (args.isNotEmpty && args[0] is Map) ? args[0] as Map : {};
                  _onStart(m);
                  return null;
                },
              );
              c.addJavaScriptHandler(handlerName: 'srStop', callback: (args) {
                _onStop();
                return null;
              });
              c.addJavaScriptHandler(handlerName: 'fcFailed', callback: (args) {
                final m = (args.isNotEmpty && args[0] is Map) ? args[0] as Map : {};
                _onFcFailed((m['why'] ?? 'unknown').toString());
                return null;
              });
              c.addJavaScriptHandler(handlerName: 'openChrome', callback: (args) {
                final m = (args.isNotEmpty && args[0] is Map) ? args[0] as Map : {};
                _openInChrome((m['url'] ?? 'https://khaledabdelsame84-create.github.io/Tasmea/').toString());
                return null;
              });
              c.addJavaScriptHandler(handlerName: 'shellVer', callback: (args) => kShellVer);
              c.addJavaScriptHandler(
                handlerName: 'srState',
                callback: (args) => {
                  'wanted': _wanted,
                  'listening': _listening,
                  'ready': _sttReady,
                  'tries': _tries,
                  'locale': _localeId ?? '',
                  'lastError': _lastError,
                  'note': _note,
                  'ver': kShellVer,
                },
              );
              c.addJavaScriptHandler(handlerName: 'orient', callback: (args) {
                final m = (args.isNotEmpty && args[0] is Map) ? args[0] as Map : {};
                final mode = (m['mode'] ?? 'portrait').toString();
                SystemChrome.setPreferredOrientations(mode == 'sensor'
                    ? <DeviceOrientation>[
                        DeviceOrientation.portraitUp,
                        DeviceOrientation.landscapeLeft,
                        DeviceOrientation.landscapeRight,
                      ]
                    : <DeviceOrientation>[DeviceOrientation.portraitUp]);
                return mode;
              });
              c.addJavaScriptHandler(handlerName: 'storeSave', callback: (args) {
                final m = (args.isNotEmpty && args[0] is Map) ? args[0] as Map : {};
                _onStoreSave((m['k'] ?? '').toString(), (m['v'] ?? '').toString());
                return null;
              });
            },
            onLoadStop: (c, url) {
              _js('window.__tasmeeSR&&window.__tasmeeSR.status("origin:127.0.0.1:$_port")');
              // load the 132 MB model in the background so the mic opens instantly later
              Timer(const Duration(milliseconds: 2500), () {
                _js('window.__fcEngine&&window.__fcEngine.warm()');
              });
            },
            onPermissionRequest: (c, req) async =>
                PermissionResponse(resources: req.resources, action: PermissionResponseAction.GRANT),
          ),
        ),
      ),
    );
  }
}
