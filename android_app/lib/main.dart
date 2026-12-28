import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:speech_to_text/speech_recognition_error.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'shim.dart';

const String kPagesUrl = 'https://khaledabdelsame84-create.github.io/Tasmea/';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  /* القراءة بالوضع الأفقي: التطبيق يدور مع الهاتف (كان مقفولًا على الوضع الرأسي) */
  SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
  ]);
  runApp(const TasmeeApp());
}

class TasmeeApp extends StatelessWidget {
  const TasmeeApp({super.key});
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'تسميع',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorSchemeSeed: const Color(0xFF0B6B4F),
        scaffoldBackgroundColor: const Color(0xFFF6F1E7),
      ),
      home: const TasmeePage(),
    );
  }
}

class TasmeePage extends StatefulWidget {
  const TasmeePage({super.key});
  @override
  State<TasmeePage> createState() => _TasmeePageState();
}

class _TasmeePageState extends State<TasmeePage> with WidgetsBindingObserver {
  InAppWebViewController? _web;
  final SpeechToText _stt = SpeechToText();
  bool _sttReady = false;
  bool _wanted = false; // JS asked us to listen
  bool _listening = false;
  String _lang = 'ar-SA';
  String? _localeId;
  List<String> _arabicLocales = [];
  bool _loadedFallback = false;
  Timer? _restartTimer;
  int _failStreak = 0;
  int _emptyStreak = 0;
  bool _started = false;
  int _tries = 0;
  String _lastError = '';
  String _note = '';
  /* النسخة تأتي من رقم البناء نفسه: اللوحة كانت تعرض 1.3.5 (25) على بناء 28، فكان رقم
     الغلاف في التشخيص لا يعني شيئًا. */
  static const String kBuild = String.fromEnvironment('APP_BUILD', defaultValue: '');
  static final String kShellVer = kBuild.isEmpty ? '1.3.5' : '1.3.5 ($kBuild)';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WakelockPlus.enable();
  }

  /* الخلفية: أندرويد يسحب الميكروفون من التطبيق الذي ليس على الشاشة، وكانت مؤقتات إعادة
     التشغيل تستمر في طلبه وهو مرفوض، فيبقى الغلاف في حالة لا يعود منها. */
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
    super.dispose();
  }

  Future<void> _js(String code) async {
    try {
      await _web?.evaluateJavascript(source: code);
    } catch (_) {}
  }

  Future<bool> _ensureStt() async {
    if (_sttReady) return true;
    _sttReady = await _stt.initialize(
      onStatus: _onStatus,
      onError: _onError,
      debugLogging: false,
    );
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
      // fall back through other Arabic variants (Egypt, Saudi, anything "ar")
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
    /* علم المكتبة وحده كان البوابة: إذا أنهى أندرويد المستمع بلا إشعار حالة يبقى العلم true،
       وكل listen() بعده يُتخطّى في صمت — الميكروفون لا يستجيب إلى آخر عمر التطبيق. */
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
        /* pauseFor is NOT an endpointer setting: the plugin runs a Dart timer of
           min(listenFor, pauseFor) from the moment listen() starts and calls stop() when
           no result has arrived for that long (speech_to_text.dart: 529-534, 542-557).
           At 1200 ms every session was killed 1.2 s in, before Android's recognizer had
           returned a single partial — the mic looked like it was listening forever.
           Google's own endpointer still ends the session at a breath; this only has to be
           longer than the time the recognizer needs to answer. */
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
      /* كل فشل يصل إلى اللوحة بنصّه: كان يُبتلع هنا، فلم يعرف أحد لماذا لا يستجيب الميكروفون */
      _listening = false;
      _note = 'listen-threw';
      _js('window.__tasmeeSR&&__tasmeeSR.nativeNote(${jsonEncode('listen-threw: $e')})');
      _js('window.__tasmeeSR&&__tasmeeSR.nativeError("listen-threw")');
      /* مستمع انهار: أعد بناءه مرة واحدة قبل المحاولة التالية */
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
    _failStreak = 0; _emptyStreak = 0;
    if (r.finalResult) {
      _js('window.__tasmeeSR&&__tasmeeSR.final($json)');
    } else {
      _js('window.__tasmeeSR&&__tasmeeSR.partial($json)');
    }
  }

  void _onLevel(double db) {
    _js('window.__tasmeeSR&&__tasmeeSR.level(${db.toStringAsFixed(1)})');
  }

  void _onStatus(String status) {
    // every status goes to the page, unmapped: the diagnostics panel shows it verbatim
    _js('window.__tasmeeSR&&__tasmeeSR.status(${jsonEncode(status)})');
    if (status == 'listening') {
      _listening = true; _started = true; _emptyStreak = 0;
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
    _lastError = id;
    // the raw native code reaches the page before anything is interpreted
    _js('window.__tasmeeSR&&__tasmeeSR.nativeError(${jsonEncode(id)})');
    if (!_wanted) return;
    // normal "nothing heard" cases: listen again, with a backoff, never in a tight loop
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
    if (id == 'error_language_not_supported' ||
        id == 'error_language_unavailable') code = 'language-not-supported';
    if (code == 'network' && _failStreak < 3) {
      _scheduleRestart(1500);
      return;
    }
    _wanted = false;
    _js('window.__tasmeeSR&&__tasmeeSR.error(${jsonEncode(code)})');
  }

  Future<void> _onStart(Map args) async {
    _lang = (args['lang'] ?? 'ar-SA').toString();
    _wanted = true;
    _failStreak = 0; _emptyStreak = 0; _started = false; _tries = 0;
    final ok = await _ensureStt();
    if (!ok) {
      _wanted = false;
      _note = 'initialize-failed';
      _js('window.__tasmeeSR&&__tasmeeSR.nativeNote("initialize-failed")');
      _js('window.__tasmeeSR&&__tasmeeSR.error("not-allowed")');
      return;
    }
    /* بحث اللغات كان يمكن أن يتعلّق بلا نهاية، فيقف الطلب قبل listen أصلًا */
    try {
      await _pickLocale().timeout(const Duration(seconds: 3));
    } catch (_) {
      _localeId = _lang.replaceAll('-', '_');
      _js('window.__tasmeeSR&&__tasmeeSR.nativeNote("locale-timeout")');
    }
    await _listenOnce();
  }

  Future<void> _openInChrome(String url) async {
    try {
      final browser = ChromeSafariBrowser();
      await browser.open(url: WebUri(url));
    } catch (_) {}
  }

  Future<void> _onStop() async {
    _wanted = false;
    _restartTimer?.cancel();
    try {
      await _stt.cancel();
    } catch (_) {}
    _listening = false;
  }

  Future<void> _loadFallback() async {
    if (_loadedFallback) return;
    _loadedFallback = true;
    await _web?.loadFile(assetFilePath: 'assets/index.html');
  }

  @override
  Widget build(BuildContext context) {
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
            initialUrlRequest: URLRequest(url: WebUri(kPagesUrl)),
            initialSettings: InAppWebViewSettings(
              javaScriptEnabled: true,
              domStorageEnabled: true,
              databaseEnabled: true,
              mediaPlaybackRequiresUserGesture: false,
              allowsInlineMediaPlayback: true,
              mixedContentMode:
                  MixedContentMode.MIXED_CONTENT_COMPATIBILITY_MODE,
              supportZoom: false,
              transparentBackground: false,
              useHybridComposition: true,
              allowFileAccessFromFileURLs: true,
              allowUniversalAccessFromFileURLs: true,
            ),
            initialUserScripts: UnmodifiableListView([
              UserScript(
                source: speechShimJs,
                injectionTime: UserScriptInjectionTime.AT_DOCUMENT_START,
              ),
            ]),
            onWebViewCreated: (c) {
              _web = c;
              c.addJavaScriptHandler(
                handlerName: 'srStart',
                callback: (args) {
                  final m = (args.isNotEmpty && args[0] is Map)
                      ? args[0] as Map
                      : {};
                  _onStart(m);
                  return null;
                },
              );
              c.addJavaScriptHandler(
                handlerName: 'srStop',
                callback: (args) {
                  _onStop();
                  return null;
                },
              );
              c.addJavaScriptHandler(
                handlerName: 'openChrome',
                callback: (args) {
                  final m = (args.isNotEmpty && args[0] is Map)
                      ? args[0] as Map
                      : {};
                  final u = (m['url'] ?? kPagesUrl).toString();
                  _openInChrome(u);
                  return null;
                },
              );
              c.addJavaScriptHandler(
                handlerName: 'orient',
                callback: (args) {
                  final m = (args.isNotEmpty && args[0] is Map)
                      ? args[0] as Map
                      : {};
                  final mode = (m['mode'] ?? 'portrait').toString();
                  SystemChrome.setPreferredOrientations(mode == 'sensor'
                      ? <DeviceOrientation>[
                          DeviceOrientation.portraitUp,
                          DeviceOrientation.landscapeLeft,
                          DeviceOrientation.landscapeRight,
                        ]
                      : <DeviceOrientation>[DeviceOrientation.portraitUp]);
                  return mode;
                },
              );
              c.addJavaScriptHandler(
                handlerName: 'shellVer',
                callback: (args) => kShellVer,
              );
              /* اللوحة تسأل الغلاف عن حالته بدل أن تخمّن */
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
            },
            onPermissionRequest: (c, req) async => PermissionResponse(
              resources: req.resources,
              action: PermissionResponseAction.GRANT,
            ),
            onReceivedError: (c, req, err) {
              if (req.isForMainFrame ?? false) _loadFallback();
            },
            onReceivedHttpError: (c, req, resp) {
              if ((req.isForMainFrame ?? false) &&
                  (resp.statusCode ?? 200) >= 400) {
                _loadFallback();
              }
            },
          ),
        ),
      ),
    );
  }
}
