import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';

import 'app/app_state.dart';
import 'ai/call_controller.dart';
import 'ai/call_overlay.dart';
import 'ai/elevenlabs_session.dart';
import 'ai/local_session.dart';
import 'ai/keep_alive.dart';
import 'app/deep_link.dart';
import 'app/offline_banner.dart';
import 'app/online.dart';
import 'app/router.dart';
import 'orders/order_store.dart';
import 'voice/platform_voice.dart';
import 'voice/voice_service.dart';
import 'data/catalogue.dart';
import 'data/places.g.dart';
import 'theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final state = await AppState.load();
  final orders = await OrderStore.load();
  runApp(WainApp(state: state, orderStore: orders));
}

class WainApp extends StatefulWidget {
  final AppState state;

  /// Where to start; tests use it to land on a route directly.
  final String initialLocation;

  /// Tests replace the real session (LiveKit, a microphone, a network) and
  /// the keep-alive (wakelock, the Android service) with fakes.
  final SessionFactory? sessionFactory;
  final MicCheck? checkMic;
  final CallKeepAlive? keepAlive;

  /// Each persona's agent; null reads the build's (config.dart). Empty is that
  /// persona's free call.
  final String? shouqAgentId;
  final String? salemAgentId;
  final Online? online;

  /// «طلباتي» on this device; tests seed one, production loads it.
  final OrderStore? orderStore;
  const WainApp({
    super.key,
    required this.state,
    this.initialLocation = '/',
    this.sessionFactory,
    this.checkMic,
    this.keepAlive,
    this.shouqAgentId,
    this.salemAgentId,
    this.online,
    this.orderStore,
  });

  @override
  State<WainApp> createState() => _WainAppState();
}

class _WainAppState extends State<WainApp> {
  late final _router = buildRouter(initialLocation: widget.initialLocation);

  /// The call lives here, above the router, so a page change she causes
  /// (`open_place`) cannot hang up her own call.
  late final CallKeepAlive _keepAlive = widget.keepAlive ?? PlatformKeepAlive();

  late final Online _online = widget.online ?? Online.platform();
  late final OrderStore _orders = widget.orderStore ?? OrderStore.ephemeral();

  late final CallController _call = CallController(
    isOffline: () => _online.offline,
    // A call is the free one when its persona names no agent (config.dart):
    // the live app spends no ElevenLabs credits since 2 October. The controller
    // asks for [local] per call, so a Salem call is free while he has none.
    sessionFactory:
        widget.sessionFactory ??
        ({required bool local}) {
          if (!local) return ElevenLabsSession();
          return LocalSession(
            onHeard: (words) => _call.hear(words),
            // The search screen speaks its own answer once voice is on — the
            // web's free call turns it on the same way. On his call too, as
            // the web's does (WainAiCall.tsx), though his answer is in his
            // chat, which reads aloud by its own switch: there this only
            // readies /search's voice for the next answer there.
            onAnswered: (_) => widget.state.setVoiceEnabled(true),
          );
        },
    keepAlive: _keepAlive,
    shouqAgentId: widget.shouqAgentId,
    salemAgentId: widget.salemAgentId,
    places: kPlaces,
    indexOf: () => searchIndex,
    // A place opens ON TOP of whatever she was showing, so back returns
    // there, and so does سالم's chat from the call's last screen; a search is
    // the Search tab, switched to with its query.
    navigate: (location) {
      // His chat is already in the stack: «اكتب لسالم» from a call placed in
      // it, or his free call's question, goes back to that chat. A second
      // chat over it kept its own copy of the lines and saved over the
      // other's, so the first conversation was lost (app-salem#4).
      if (location == '/salem' && _toSalemChat()) return;
      // /privacy is pushed too: from the call sheet it opens over the page,
      // so back returns there, and `go` would have dropped that page.
      if (location.startsWith('/places/') ||
          location.startsWith('/salem') ||
          location == '/privacy') {
        _router.push(location);
      } else {
        _router.go(location);
      }
    },
    checkMic: widget.checkMic ?? checkMicrophone,
  );

  late final ChildBackButtonDispatcher _back = _router.backButtonDispatcher
      .createChildBackButtonDispatcher();

  StreamSubscription<Uri>? _links;

  /// Brings his chat back to the top when it is in the stack, and says
  /// whether it was (see the `navigate` above). What was opened over it
  /// during his call is popped down to the chat's own page, found by its key
  /// rather than counted: a count of the router's pages left a dialog or a
  /// sheet over them uncounted, so the last pop took the dialog and the chat
  /// stayed covered. `isFirst` stops it whatever happens.
  bool _toSalemChat() {
    final matches = _router.routerDelegate.currentConfiguration.matches;
    final at = matches.lastIndexWhere((m) => m.matchedLocation == '/salem');
    if (at < 0) return false;
    final chat = matches[at].pageKey;
    _router.routerDelegate.navigatorKey.currentState?.popUntil(
      (r) =>
          r.isFirst || (r.settings is Page && (r.settings as Page).key == chat),
    );
    return true;
  }

  @override
  void initState() {
    super.initState();
    _listenForLinks();
    final k = _keepAlive;
    if (k is PlatformKeepAlive) k.onHangUp = () => _call.hangUp();
    // Back while the call sheet is up acts on the SHEET: a live call shrinks
    // to its bar, a finished one closes. The sheet sits above the router, so
    // without this, back reached the page hidden under it — or closed the app.
    // After the first frame: taking priority asserts that the root dispatcher
    // already has the router's own callback, which it gets when the Router
    // first builds.
    _back.addCallback(_onBack);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _back.takePriority();
    });
    _call.addListener(_syncSystemBack);
  }

  Future<bool> _onBack() async {
    if (!_call.sheetOpen) return false;
    if (_call.active) {
      _call.minimise();
    } else {
      _call.closeSheet();
    }
    return true;
  }

  /// Android 16 delivers back to the app only while the framework says it
  /// will handle it, and the navigator alone says no on Home — so with the
  /// sheet open on Home, back would have left the app.
  bool _sheetWasOpen = false;
  void _syncSystemBack() {
    if (_call.sheetOpen == _sheetWasOpen) return;
    _sheetWasOpen = _call.sheetOpen;
    if (_sheetWasOpen) SystemNavigator.setFrameworkHandlesBack(true);
  }

  bool _onNavigation(NavigationNotification n) {
    SystemNavigator.setFrameworkHandlesBack(n.canHandlePop || _call.sheetOpen);
    return true;
  }

  /// A forwarded invitation opens the place in the app. The browser build IS
  /// the page, so it has no links to catch.
  Future<void> _listenForLinks() async {
    if (kIsWeb) return;
    try {
      final links = AppLinks();
      final first = await links.getInitialLink();
      // Cold start from a link: the place opens over Home, so back (or the
      // iOS swipe) lands somewhere instead of closing the app.
      if (first != null) _open(first);
      _links = links.uriLinkStream.listen(_open, onError: (_) {});
    } catch (_) {
      /* a platform without link support: nothing to catch */
    }
  }

  void _open(Uri link) => openLink(_router, link);

  late final VoiceService _voice = VoiceService(
    player: AudioClipPlayer(),
    tts: PlatformTts(),
    persona: () => widget.state.persona,
  );

  @override
  void dispose() {
    _links?.cancel();
    _call.removeListener(_syncSystemBack);
    _back.removeCallback(_onBack);
    _voice.dispose();
    if (widget.online == null) _online.dispose();
    _call.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<AppState>.value(value: widget.state),
        ChangeNotifierProvider<CallController>.value(value: _call),
        ChangeNotifierProvider<VoiceService>.value(value: _voice),
        ChangeNotifierProvider<Online>.value(value: _online),
        ChangeNotifierProvider<OrderStore>.value(value: _orders),
      ],
      child: MaterialApp.router(
        title: 'وين',
        debugShowCheckedModeBanner: false,
        // Arabic throughout, right-to-left, the same as the web site — there
        // is no English UI here to fall back to.
        locale: const Locale('ar'),
        supportedLocales: const [Locale('ar')],
        localizationsDelegates: const [
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        theme: buildWainTheme(),
        routerConfig: _router,
        onNavigationNotification: _onNavigation,
        // The default chrome for every screen; the dark ones override it
        // with their own region, which wins because it is painted later.
        builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
          value: kChromeOnLight,
          child: Stack(
            textDirection: TextDirection.rtl,
            children: [
              // While the full call sheet is up the page under it takes no
              // keyboard focus. BlockSemantics hides it from a screen reader,
              // not from the keyboard: Tab walked the hidden page, and Enter on
              // «ابدأ الكتابة» behind a live call pushed his chat under the
              // sheet (2 December; the web made its page inert on 10 November).
              Positioned.fill(
                child: Selector<CallController, bool>(
                  selector: (_, c) => c.sheetOpen,
                  builder: (_, open, frame) =>
                      ExcludeFocus(excluding: open, child: frame!),
                  child: OfflineFrame(child: child ?? const SizedBox.shrink()),
                ),
              ),
              const CallOverlay(),
            ],
          ),
        ),
      ),
    );
  }
}
