// The call centre's app half, repaired on 2 December: what the round's scan
// measured in the app and the web had already fixed. Every check here was run
// against the app as it was before the fix it holds and went red; the ones
// marked as controls passed there, as they should.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:wain/ai/agent_health.dart';
import 'package:wain/ai/agent_job.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/ai/config.dart';
import 'package:wain/ai/salem_chat.dart';
import 'package:wain/ai/salem_transcript.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/data/catalogue.dart' show getPlace;
import 'package:wain/data/places.g.dart';
import 'package:wain/data/voice_lines.dart';
import 'package:wain/main.dart' show WainApp;
import 'package:wain/map/wain_map.dart' show debugTileUrl;
import 'package:wain/screens/privacy_screen.dart';
import 'package:wain/screens/salem_screen.dart';
import 'package:wain/screens/search_screen.dart';
import 'package:wain/theme/app_theme.dart';
import 'package:wain/voice/voice_service.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import 'support.dart';

/// Records what was said, and stops nothing.
class _RecVoice extends VoiceService {
  _RecVoice()
    : super(
        player: _NoPlayer(),
        tts: _NoTts(),
        persona: () => PersonaId.shouq,
        ttsUrl: '',
      );
  final said = <List<String>>[];

  @override
  Future<void> speak(List<SpeechPart> parts, {PersonaId? persona}) async =>
      said.add([for (final p in parts) p.text]);

  @override
  Future<void> stop() async {}
}

class _NoPlayer implements ClipPlayer {
  @override
  Future<bool> playBytes(Uint8List mp3) async => true;
  @override
  Future<int> playClips(List<Clip> clips) async => clips.length;
  @override
  Future<void> stop() async {}
}

class _NoTts implements TtsBackend {
  @override
  Future<void> speakLines(List<String> lines) async {}
  @override
  Future<void> stop() async {}
}

/// A socket in memory, driven by the widget test's clock.
class _MemChannel implements WebSocketChannel {
  final incoming = StreamController<dynamic>();
  final sent = <Map<String, dynamic>>[];
  late final _Sink _sink = _Sink(sent);

  void say(Map<String, dynamic> m) => incoming.add(jsonEncode(m));

  @override
  Stream<dynamic> get stream => incoming.stream;
  @override
  WebSocketSink get sink => _sink;
  @override
  Future<void> get ready => Future.value();
  @override
  int? get closeCode => null;
  @override
  String? get closeReason => null;
  @override
  String? get protocol => 'convai';
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _Sink implements WebSocketSink {
  final List<Map<String, dynamic>> sent;
  _Sink(this.sent);
  @override
  void add(dynamic data) =>
      sent.add(jsonDecode(data as String) as Map<String, dynamic>);
  @override
  Future<void> close([int? closeCode, String? closeReason]) async {}
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

/// One screen, with the providers the call centre reads and somewhere for its
/// links to go.
Widget _host(
  Widget screen, {
  required AppState state,
  required CallController call,
  required VoiceService voice,
}) {
  final router = GoRouter(
    routes: [
      GoRoute(path: '/', builder: (_, _) => screen),
      GoRoute(path: '/salem', builder: (_, _) => const Text('his chat')),
      GoRoute(path: '/find', builder: (_, _) => const Text('find')),
      GoRoute(
        path: '/explore',
        builder: (_, s) => Text('explore ${s.uri.query}'),
      ),
      GoRoute(
        path: '/search',
        builder: (_, s) => Text('search for ${s.uri.queryParameters['q']}'),
      ),
      GoRoute(
        path: '/places/:slug',
        builder: (_, s) => Text('place ${s.pathParameters['slug']}'),
      ),
    ],
  );
  return MultiProvider(
    providers: [
      ChangeNotifierProvider<AppState>.value(value: state),
      ChangeNotifierProvider<CallController>.value(value: call),
      ChangeNotifierProvider<VoiceService>.value(value: voice),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      builder: (context, w) =>
          Directionality(textDirection: TextDirection.rtl, child: w!),
    ),
  );
}

Future<void> _pumpHost(WidgetTester t, Widget host) async {
  t.view.physicalSize = const Size(390, 3200) * 2;
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
  await t.pumpWidget(host);
  await t.pump();
  await t.pump(const Duration(milliseconds: 400));
}

/// The whole app at a route, with fake call sessions.
Future<List<FakeSession>> _app(
  WidgetTester t,
  String location, {
  String shouqAgentId = 'agent_test',
  String salemAgentId = '',
}) async {
  final sessions = <FakeSession>[];
  t.view.physicalSize = const Size(390, 844) * 2;
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
  await t.pumpWidget(
    WainApp(
      state: AppState.ephemeral(),
      initialLocation: location,
      sessionFactory: ({required bool local}) {
        final s = FakeSession()..local = local;
        sessions.add(s);
        return s;
      },
      checkMic: () async => MicResult.ok,
      keepAlive: FakeKeepAlive(),
      shouqAgentId: shouqAgentId,
      salemAgentId: salemAgentId,
    ),
  );
  await t.pump(const Duration(milliseconds: 300));
  return sessions;
}

Future<void> _settle(WidgetTester t, [int frames = 6]) async {
  for (var i = 0; i < frames; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

/// The routes in the stack, read off the root navigator: the call sheet sits
/// above the router, and a covered route is offstage to a finder.
List<String> _locations(WidgetTester t) {
  final router = GoRouter.of(t.element(find.byType(Navigator).first));
  return [
    for (final m in router.routerDelegate.currentConfiguration.matches)
      m.matchedLocation,
  ];
}

/// The sheet's own words, so the page under it cannot satisfy a check.
Finder _inSheet(Finder f) =>
    find.descendant(of: find.byKey(const ValueKey('call-sheet')), matching: f);

/// Whether keyboard focus is on the call sheet or inside it.
bool _focusInSheet() {
  final ctx = FocusManager.instance.primaryFocus?.context;
  if (ctx == null) return false;
  if (ctx.widget.key == const ValueKey('call-sheet')) return true;
  var found = false;
  ctx.visitAncestorElements((e) {
    if (e.widget.key == const ValueKey('call-sheet')) {
      found = true;
      return false;
    }
    return true;
  });
  return found;
}

/// The sheet control keyboard focus is on, by its key, if any.
String? _focusedKey() {
  final ctx = FocusManager.instance.primaryFocus?.context;
  if (ctx == null) return null;
  String? key;
  ctx.visitAncestorElements((e) {
    final k = e.widget.key;
    if (k is ValueKey<String> && k.value.startsWith('call-')) {
      key = k.value;
      return false;
    }
    return true;
  });
  return key == 'call-sheet' ? null : key;
}

const _notAvailable = 'The AI agent you are trying to reach is not available.';

void main() {
  // The call bar draws his name; measured in the face a phone shows, or the
  // test font's square glyphs overflow it (call_life_test.dart says the same).
  setUpAll(() async {
    final loader = FontLoader(kFontFamily);
    for (final w in const ['Regular', 'SemiBold', 'Bold']) {
      loader.addFont(rootBundle.load('assets/fonts/Rubik-$w.ttf'));
    }
    await loader.load();
  });
  setUp(() {
    AgentJobs.instance.reset();
    AgentHealth.instance.reset();
    SalemTranscript.instance.clear();
    debugTileUrl = '';
  });
  tearDown(() {
    AgentJobs.instance.reset();
    AgentHealth.instance.reset();
    SalemTranscript.instance.clear();
    debugTileUrl = null;
  });

  // R1. At about 11:22 UTC on 2 December two real sessions on the live site,
  // her widget and his typed chat, were refused at start with code 3000 and
  // this reason. Both agents at once, so it is the account; the app's two
  // checks knew only the words for credits, so its call rang the agent again
  // instead of falling back to the free one.
  group('the refusal of 2 December is the account', () {
    test('the call\'s check and the chat\'s know it, in any case', () {
      for (final check in [isQuotaRefusal, isUnavailable]) {
        expect(check(_notAvailable), isTrue);
        expect(check(_notAvailable.toUpperCase()), isTrue);
        expect(check(_notAvailable.toLowerCase()), isTrue);
        expect(check('Failed to start session: $_notAvailable'), isTrue);
        expect(
          check(jsonEncode({'code': 3000, 'reason': _notAvailable})),
          isTrue,
        );
        expect(
          check(_notAvailable.substring(0, _notAvailable.length - 1)),
          isTrue,
          reason: 'without its full stop',
        );
      }
    });

    test('the old words still are, and nothing near the new one is', () {
      for (final check in [isQuotaRefusal, isUnavailable]) {
        for (final s in [
          "[quota_exceeded] You've run out of credits",
          'insufficient_credits',
        ]) {
          expect(check(s), isTrue, reason: s);
        }
        for (final s in [
          '',
          'The AI agent you are trying to reach is busy.',
          'agent not available',
          // The chat's own answer to a tool nobody registered.
          'not available in text chat',
          'Data stream error',
          'max_duration_exceeded',
        ]) {
          expect(check(s), isFalse, reason: s);
        }
      }
    });

    test('a call refused with it says so and makes the next call the free '
        'one', () async {
      final sessions = <FakeSession>[];
      final c = testController(sessions: sessions);
      await c.start();
      expect(sessions.single.local, isFalse);
      sessions.single.onError!('Failed to start session: $_notAvailable');
      expect(c.phase, CallPhase.failed);
      expect(c.error, CallCopy.agentUnavailable);
      expect(c.isFree(CallPersona.shouq), isTrue);
      c.dispose();
    });
  });

  // C11. A recogniser error that came after the free call's answer turned the
  // call into a failure over the answer it had just opened. Held in
  // local_session_test.dart, where the fake recogniser lives.

  // C39. His failed agent call offered no «اكتب لسالم»: the sheet compared the
  // error with HER failure line only.
  testWidgets('his failed call offers «اكتب لسالم», as hers does', (t) async {
    final sessions = await _app(t, '/', salemAgentId: 'agent_salem_test');
    final c = read<CallController>(t, find.byType(Scaffold));
    await c.start(persona: CallPersona.salem);
    await t.pump();
    expect(sessions.single.local, isFalse, reason: 'his agent call');
    sessions.single.onError!('refused');
    await t.pump(const Duration(milliseconds: 100));
    expect(c.error, salemCallCopy.callFailed);
    expect(find.byKey(const ValueKey('call-type-salem')), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  // C40. The web since 12 November: a line that opened and then dropped is a
  // failed call. The app showed «انتهت المكالمة» with a clock, which says the
  // call ended the way calls end. The drop reaches the app as a disconnect
  // with elevenlabs_agents 0.6.1's reason 'error' (elevenlabs_session_test).
  testWidgets('a live agent line that drops says it failed, with the ways '
      'on', (t) async {
    final sessions = await _app(t, '/');
    final c = read<CallController>(t, find.byType(Scaffold));
    await c.start();
    await t.pump();
    sessions.single.onConnected!();
    await t.pump(const Duration(milliseconds: 100));
    sessions.single.onDisconnected!(dropped: true);
    await t.pump(const Duration(milliseconds: 100));
    expect(c.phase, CallPhase.failed);
    expect(_inSheet(find.text(CallCopy.callFailed)), findsOneWidget);
    expect(_inSheet(find.text(CallCopy.ended)), findsNothing);
    expect(find.byKey(const ValueKey('call-type-salem')), findsOneWidget);
    expect(find.byKey(const ValueKey('call-again')), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  // C30. The web's sheet has the microphone note and a «الخصوصية» link in
  // every phase since 26 November (M10). The app's had the note while ringing
  // only, and no way to the privacy page but the consent sheet's «التفاصيل»,
  // which the free call never shows.
  group('the sheet says what the microphone is for, and links the privacy '
      'page', () {
    testWidgets('in every phase', (t) async {
      final semantics = t.ensureSemantics();
      final sessions = await _app(t, '/');
      final c = read<CallController>(t, find.byType(Scaffold));
      await c.start();
      await t.pump();
      expect(c.phase, CallPhase.ringing);
      expect(_inSheet(find.text(CallCopy.micNote)), findsOneWidget);
      expect(_inSheet(find.text('الخصوصية')), findsOneWidget);
      sessions.single.onConnected!();
      await t.pump(const Duration(milliseconds: 100));
      expect(_inSheet(find.text(CallCopy.micNote)), findsOneWidget);
      expect(_inSheet(find.text('الخصوصية')), findsOneWidget);
      // A finger's target, and a name a screen reader can say.
      await expectLater(t, meetsGuideline(androidTapTargetGuideline));
      await expectLater(t, meetsGuideline(labeledTapTargetGuideline));
      semantics.dispose();
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      expect(c.phase, CallPhase.ended);
      expect(_inSheet(find.text('الخصوصية')), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('on a live call it opens beside the call, which goes on', (
      t,
    ) async {
      final sessions = await _app(t, '/');
      final c = read<CallController>(t, find.byType(Scaffold));
      await c.start();
      await t.pump();
      sessions.single.onConnected!();
      await t.pump(const Duration(milliseconds: 100));
      await t.tap(_inSheet(find.text('الخصوصية')));
      await _settle(t);
      expect(find.byType(PrivacyScreen), findsOneWidget);
      expect(c.phase, CallPhase.live, reason: 'the call is not hung up');
      expect(c.minimised, isTrue, reason: 'it shrinks to its bar');
      expect(find.byKey(const ValueKey('call-bar')), findsOneWidget);
      expect(sessions.single.ended, isFalse);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('after a call it closes the sheet first', (t) async {
      final sessions = await _app(t, '/');
      final c = read<CallController>(t, find.byType(Scaffold));
      await c.start();
      await t.pump();
      sessions.single.onConnected!();
      await t.pump(const Duration(milliseconds: 100));
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      await t.tap(_inSheet(find.text('الخصوصية')));
      await _settle(t);
      expect(find.byKey(const ValueKey('call-sheet')), findsNothing);
      expect(find.byType(PrivacyScreen), findsOneWidget);
      await t.binding.handlePopRoute();
      await _settle(t);
      expect(find.byType(PrivacyScreen), findsNothing);
      expect(
        find.text('إلى وين؟'),
        findsOneWidget,
        reason: 'opened over the page, so back returns to it',
      );
      await t.pumpWidget(const SizedBox());
    });
  });

  // C19. BlockSemantics hides the page from a screen reader, not from the
  // keyboard: Tab walked the hidden page, and Enter on a control behind the
  // sheet acted under a live call — «ابدأ الكتابة» pushed his chat under it.
  testWidgets('a keyboard stays on the call sheet: Enter does not act on the '
      'page under it, and Tab walks the sheet', (t) async {
    final sessions = await _app(t, '/find');
    final c = read<CallController>(t, find.byType(Scaffold));
    final button = find.descendant(
      of: find.byKey(const ValueKey('find-type-action')),
      matching: find.byType(Text),
    );
    Focus.of(t.element(button.first)).requestFocus();
    await t.pump();
    expect(FocusManager.instance.primaryFocus, isNotNull);
    expect(_focusInSheet(), isFalse, reason: 'control: on the page');

    await c.start();
    await t.pump();
    sessions.single.onConnected!();
    await t.pump(const Duration(milliseconds: 100));
    expect(_focusInSheet(), isTrue, reason: 'focus moved onto the sheet');
    // A page asking for focus while the sheet is up — an autofocus on a page
    // her open_place pushed, his chat refocusing its box — does not get it.
    Focus.of(t.element(button.first)).requestFocus();
    await t.pump();
    expect(_focusInSheet(), isTrue, reason: 'the page cannot take it back');
    await t.sendKeyEvent(LogicalKeyboardKey.enter);
    await _settle(t, 3);
    expect(
      _locations(t).last,
      '/callcenter',
      reason: 'nothing under the sheet was pressed',
    );
    expect(c.phase, CallPhase.live);
    expect(c.sheetOpen, isTrue);

    final stops = <bool>[];
    final reached = <String>{};
    for (var i = 0; i < 8; i++) {
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      await t.pump();
      stops.add(_focusInSheet());
      if (_focusedKey() case final k?) reached.add(k);
    }
    expect(stops, everyElement(isTrue), reason: 'every Tab stop is the sheet');
    expect(reached, contains('call-hangup'), reason: 'and «إنهاء» is one');
    await t.pumpWidget(const SizedBox());
  });

  // C20. The device voice read /search's answer aloud over a live agent call,
  // into the open microphone (her show_places opens /search mid-call), and
  // سالم's chat read his reply aloud the same way. The web gates both on
  // callListening() since 10 and 12 November.
  group('nothing is read aloud while a call is listening', () {
    testWidgets('/search, and not after the hang-up either', (t) async {
      final state = AppState.ephemeral()..setVoiceEnabled(true);
      final voice = _RecVoice();
      final sessions = <FakeSession>[];
      final call = testController(sessions: sessions);
      await call.start();
      sessions.single.onConnected!();
      expect(call.phase, CallPhase.live);
      await _pumpHost(
        t,
        _host(
          const Scaffold(body: SearchScreen(initialQuery: 'قهوة')),
          state: state,
          call: call,
          voice: voice,
        ),
      );
      await t.pump(const Duration(milliseconds: 1200));
      expect(voice.said, isEmpty, reason: 'her agent is on the line');
      await call.hangUp();
      // A rebuild after the call: the answer read during it is not read now.
      await t.tap(find.byKey(const ValueKey('kind-all')));
      await t.pump();
      await t.pump(const Duration(milliseconds: 1200));
      expect(voice.said, isEmpty, reason: 'nor once the line is closed');
      call.dispose();
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('control: /search reads with no call', (t) async {
      final state = AppState.ephemeral()..setVoiceEnabled(true);
      final voice = _RecVoice();
      final call = testController(sessions: []);
      await _pumpHost(
        t,
        _host(
          const Scaffold(body: SearchScreen(initialQuery: 'قهوة')),
          state: state,
          call: call,
          voice: voice,
        ),
      );
      await t.pump(const Duration(milliseconds: 1200));
      expect(voice.said, hasLength(1));
      call.dispose();
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('his chat, while a call listens; and again once it is over', (
      t,
    ) async {
      final state = AppState.ephemeral()..setSalemReadAloud(true);
      final voice = _RecVoice();
      final sessions = <FakeSession>[];
      final call = testController(sessions: sessions);
      await _pumpHost(
        t,
        _host(
          const SalemScreen(salemAgentId: ''),
          state: state,
          call: call,
          voice: voice,
        ),
      );
      await call.start();
      sessions.single.onConnected!();
      await t.pump();
      await t.enterText(find.byKey(const ValueKey('chat-input')), 'قهوة');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(
        find.byKey(const ValueKey('chat-places')),
        findsOneWidget,
        reason: 'he answered',
      );
      expect(voice.said, isEmpty, reason: 'and nothing went into the call');
      await call.hangUp();
      await t.enterText(find.byKey(const ValueKey('chat-input')), 'بحر');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(voice.said, hasLength(1), reason: 'read once the call is over');
      call.dispose();
      await t.pumpWidget(const SizedBox());
    });
  });

  // C42. A question typed on /search is the visitor's latest, answered on the
  // device: it replaces whatever job an earlier agent left, or the next agent
  // is told the older question (the web's noteTypedQuestion, 14 November).
  group('a question typed on /search is the job', () {
    Future<void> search(WidgetTester t) => _pumpHost(
      t,
      _host(
        const Scaffold(body: SearchScreen(initialQuery: '')),
        state: AppState.ephemeral(),
        call: testController(sessions: []),
        voice: _RecVoice(),
      ),
    );
    final slug = kPlaces.first.slug;

    testWidgets('typed: it replaces her call\'s job, and no agent is told it', (
      t,
    ) async {
      writeJob(JobAgent.shouqCall, asked: 'قهوة', shown: [slug]);
      expect(jobToTell(JobAgent.salemCall)?.asked, 'قهوة', reason: 'control');
      await search(t);
      await t.enterText(find.byKey(const ValueKey('search-input')), 'بحر');
      await t.pump();
      final job = readJob()!;
      expect(job.asked, 'بحر');
      expect(job.shown, isEmpty, reason: 'her places are not carried');
      expect(job.local, isTrue);
      expect(jobToTell(JobAgent.salemCall), isNull);
      expect(jobToTell(JobAgent.salemChat), isNull);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('a suggestion picked is a question typed', (t) async {
      writeJob(JobAgent.shouqCall, asked: 'قهوة', shown: [slug]);
      await search(t);
      await t.tap(find.text('بحر').first);
      await t.pump();
      expect(readJob()!.asked, 'بحر');
      expect(readJob()!.local, isTrue);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('the same question typed again keeps the agent\'s places', (
      t,
    ) async {
      writeJob(JobAgent.shouqCall, asked: 'بحر', shown: [slug]);
      await search(t);
      await t.enterText(find.byKey(const ValueKey('search-input')), 'بحر ');
      await t.pump();
      expect(readJob()!.by, JobAgent.shouqCall);
      expect(readJob()!.shown, [slug]);
      expect(jobToTell(JobAgent.salemCall), isNotNull);
      await t.pumpWidget(const SizedBox());
    });
  });

  // C10. His free call placed from his own chat went to /search with `go`,
  // which dropped his chat from the stack, and her answer card answered a
  // question asked of him. The web answers it in his chat (WainAiCall.tsx).
  group('his free call answers in his chat', () {
    Future<void> askInChat(WidgetTester t, String text) async {
      await t.enterText(find.byKey(const ValueKey('chat-input')), text);
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
    }

    testWidgets('in the chat it was placed from, read against what the chat '
        'showed, and nowhere else', (t) async {
      final sessions = await _app(t, '/salem');
      await askInChat(t, 'بحر');
      final shown = SalemTranscript.instance.lines
          .whereType<ChatPlaces>()
          .last
          .slugs;
      expect(shown.length, greaterThan(1));
      await t.tap(find.byKey(const ValueKey('chat-call-salem')));
      await t.pump();
      await t.pump();
      expect(sessions.single.local, isTrue, reason: 'the free call');
      sessions.single.onConnected!();
      await t.pump();
      // What LocalSession does with the words it heard, then the sheet steps
      // aside.
      await sessions.single.tools['show_places']!({'query': 'الثاني'});
      sessions.single.onDisconnected!();
      await _settle(t);

      final where = _locations(t);
      expect(where.where((l) => l == '/salem'), hasLength(1));
      expect(where.where((l) => l.startsWith('/search')), isEmpty);
      expect(find.byKey(const ValueKey('chat-call-salem')), findsOneWidget);
      final lines = SalemTranscript.instance.lines;
      expect(
        lines.whereType<ChatText>().where(
          (l) => l.role == 'user' && l.text == 'الثاني',
        ),
        hasLength(1),
        reason: 'his question, as the visitor\'s own line',
      );
      expect(
        lines.whereType<ChatPlace>().last.slug,
        shown[1],
        reason: '«الثاني» is the chat\'s second',
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('a place opened over the chat during the call: the chat comes '
        'back to the top, once', (t) async {
      final sessions = await _app(t, '/salem');
      await t.tap(find.byKey(const ValueKey('chat-call-salem')));
      await t.pump();
      await t.pump();
      sessions.single.onConnected!();
      await t.pump();
      final c = read<CallController>(t, find.byType(SalemScreen));
      c.minimise();
      await t.pump();
      GoRouter.of(t.element(find.byType(SalemScreen)))
          .push('/places/${kPlaces.first.slug}');
      await _settle(t, 4);
      await sessions.single.tools['show_places']!({'query': 'قهوة'});
      sessions.single.onDisconnected!();
      await _settle(t);
      final where = _locations(t);
      expect(where.last, '/salem');
      expect(where.where((l) => l == '/salem'), hasLength(1));
      expect(
        SalemTranscript.instance.lines.whereType<ChatPlaces>().last.query,
        'قهوة',
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('a chat connected to his agent answers it on the device: the '
        'free call\'s words do not go down the socket', (t) async {
      // His agent refused for credits lately, so his call is the free one
      // while his chat is still on its socket.
      AgentHealth.instance.markUnavailable();
      final ch = _MemChannel();
      final sessions = <FakeSession>[];
      final call = testController(
        sessions: sessions,
        salemAgentId: 'agent_salem_test',
      );
      await _pumpHost(
        t,
        _host(
          SalemScreen(connect: (_, _) => ch, salemAgentId: 'agent_test'),
          state: AppState.ephemeral()..setAiConsent(true),
          call: call,
          voice: _RecVoice(),
        ),
      );
      ch.say({'type': 'conversation_initiation_metadata'});
      await t.pump();
      ch.say({
        'type': 'agent_response',
        'agent_response_event': {'agent_response': 'هلا! أنا سالم.'},
      });
      await t.pump(const Duration(milliseconds: 100));
      expect(find.byKey(const ValueKey('chat-places')), findsNothing);

      await call.start(persona: CallPersona.salem);
      expect(sessions.single.local, isTrue);
      sessions.single.onConnected!();
      await sessions.single.tools['show_places']!({'query': 'قهوة'});
      sessions.single.onDisconnected!();
      await _settle(t);

      expect(
        ch.sent.where((m) => m['type'] == 'user_message'),
        isEmpty,
        reason: 'what the free call heard stays on the device',
      );
      expect(find.byKey(const ValueKey('chat-places')), findsOneWidget);
      call.dispose();
      await t.pumpWidget(const SizedBox());
    });

    // His chat on his agent's socket while his call is the free one: the
    // account refused lately, and the chat opened before that is still on.
    Future<(_MemChannel, CallController, List<FakeSession>)> agentChat(
      WidgetTester t,
    ) async {
      AgentHealth.instance.markUnavailable();
      final ch = _MemChannel();
      final sessions = <FakeSession>[];
      final call = testController(
        sessions: sessions,
        salemAgentId: 'agent_salem_test',
      );
      await _pumpHost(
        t,
        _host(
          SalemScreen(connect: (_, _) => ch, salemAgentId: 'agent_test'),
          state: AppState.ephemeral()..setAiConsent(true),
          call: call,
          voice: _RecVoice(),
        ),
      );
      ch.say({'type': 'conversation_initiation_metadata'});
      await t.pump();
      ch.say({
        'type': 'agent_response',
        'agent_response_event': {'agent_response': 'هلا! أنا سالم.'},
      });
      await t.pump(const Duration(milliseconds: 100));
      return (ch, call, sessions);
    }

    // What LocalSession does with the words it heard, then the sheet steps
    // aside.
    Future<void> heard(
      WidgetTester t,
      CallController call,
      List<FakeSession> sessions,
      String words, {
      void Function()? between,
    }) async {
      await call.start(persona: CallPersona.salem);
      expect(sessions.last.local, isTrue, reason: 'his free call');
      sessions.last.onConnected!();
      await sessions.last.tools['show_places']!({'query': words});
      between?.call();
      sessions.last.onDisconnected!();
      await _settle(t);
    }

    // Review of 2 December. The chips under the answer his free call got sent
    // «غيره» or «وين بالضبط؟» down his agent's socket: the list they mean
    // was answered on the device and never his agent's. The web answers a
    // chip under a local answer locally since 14 November.
    testWidgets('a chip under that answer is answered on the device too', (
      t,
    ) async {
      final (ch, call, sessions) = await agentChat(t);
      await heard(t, call, sessions, 'قهوة');
      const where = ValueKey('chat-chip-وين بالضبط؟');
      expect(find.byKey(where), findsOneWidget, reason: 'its chips are up');
      await t.tap(find.byKey(where));
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(
        ch.sent.where((m) => m['type'] == 'user_message'),
        isEmpty,
        reason: 'the chip did not go to his agent',
      );
      expect(
        find.byKey(const ValueKey('chat-typing')),
        findsNothing,
        reason: 'nothing is awaited from him',
      );
      expect(
        find.byKey(const ValueKey('chat-where')),
        findsOneWidget,
        reason: 'answered here: the place, on the map',
      );
      call.dispose();
      await t.pumpWidget(const SizedBox());
    });

    // The controller writes no job over his chat's own list, so «الثاني» from
    // his free call is the second of the list his AGENT showed (the web's
    // `chatKeepsJob`). With that write, the job became the one word with
    // nothing shown, and the chat had no list to count in.
    testWidgets('over his agent\'s list «الثاني» is his agent\'s second', (
      t,
    ) async {
      final (ch, call, sessions) = await agentChat(t);
      ch.say({
        'type': 'client_tool_call',
        'client_tool_call': {
          'tool_call_id': 'c1',
          'tool_name': 'show_places',
          'parameters': {'query': 'بحر'},
        },
      });
      await t.pump();
      await t.pump(const Duration(milliseconds: 50));
      final listed = readJob()!;
      expect(listed.by, JobAgent.salemChat, reason: 'control: his list');
      expect(listed.shown.length, greaterThan(1));
      late AgentJob held;
      await heard(
        t,
        call,
        sessions,
        'الثاني',
        between: () => held = readJob()!,
      );
      expect(held.by, JobAgent.salemChat, reason: 'the chat keeps its job');
      expect(held.asked, 'بحر');
      expect(held.shown, listed.shown);
      final second = getPlace(listed.shown[1])!;
      expect(readJob()!.picked, second.slug);
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('chat-picked')),
          matching: find.text(second.nameAr),
        ),
        findsWidgets,
      );
      expect(ch.sent.where((m) => m['type'] == 'user_message'), isEmpty);
      call.dispose();
      await t.pumpWidget(const SizedBox());
    });

    // review app-calls-2: the 45 s wait gave up on his reply, but the
    // «يدوّر عن…» his tool set stayed up with it, so the composer stayed
    // locked for the rest of the chat. Giving up clears it too.
    testWidgets('a reply that never comes lets the next message through', (
      t,
    ) async {
      final (ch, call, sessions) = await agentChat(t);
      ch.say({
        'type': 'client_tool_call',
        'client_tool_call': {
          'tool_call_id': 'c9',
          'tool_name': 'show_places',
          'parameters': {'query': 'بحر'},
        },
      });
      await t.pump();
      await t.pump(const Duration(milliseconds: 50));
      expect(
        find.byKey(const ValueKey('chat-doing')),
        findsOneWidget,
        reason: 'control: the working line is up',
      );
      await t.pump(const Duration(seconds: 46));
      expect(
        find.byKey(const ValueKey('chat-doing')),
        findsNothing,
        reason: 'given up: the working line goes with the dots',
      );
      await t.enterText(find.byType(TextField).last, 'قهوة');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      expect(
        ch.sent.where((m) => m['type'] == 'user_message'),
        hasLength(1),
        reason: 'the next message is sent, not refused for a stale wait',
      );
      call.dispose();
      await t.pumpWidget(const SizedBox());
    });

    // The chat the call was placed from is gone (a tab was chosen while the
    // call was a bar): one is opened, and it takes the question once it has
    // drawn — the path no other check here takes.
    testWidgets('a chat no longer in the stack is opened, and answers there', (
      t,
    ) async {
      final sessions = await _app(t, '/salem');
      await t.tap(find.byKey(const ValueKey('chat-call-salem')));
      await t.pump();
      await t.pump();
      sessions.single.onConnected!();
      await t.pump();
      final c = read<CallController>(t, find.byType(SalemScreen));
      c.minimise();
      await t.pump();
      GoRouter.of(t.element(find.byType(SalemScreen))).go('/explore');
      await _settle(t, 4);
      expect(_locations(t).contains('/salem'), isFalse, reason: 'control');
      await sessions.single.tools['show_places']!({'query': 'قهوة'});
      sessions.single.onDisconnected!();
      await _settle(t);
      final where = _locations(t);
      expect(where.last, '/salem');
      expect(where.where((l) => l == '/salem'), hasLength(1));
      final lines = SalemTranscript.instance.lines;
      expect(
        lines.whereType<ChatText>().where(
          (l) => l.role == 'user' && l.text == 'قهوة',
        ),
        hasLength(1),
      );
      expect(lines.whereType<ChatPlaces>().last.query, 'قهوة');
      await t.pumpWidget(const SizedBox());
    });

    // Two places and a dialog over the chat. The chat's pages were counted
    // and that many pops made: the dialog is a route the count did not see,
    // so the last pop took it and the chat stayed under a place.
    testWidgets('two places and a dialog over the chat all go: the chat is on '
        'top, once', (t) async {
      final sessions = await _app(t, '/salem');
      await t.tap(find.byKey(const ValueKey('chat-call-salem')));
      await t.pump();
      await t.pump();
      sessions.single.onConnected!();
      await t.pump();
      final c = read<CallController>(t, find.byType(SalemScreen));
      c.minimise();
      await t.pump();
      final router = GoRouter.of(t.element(find.byType(SalemScreen)));
      router.push('/places/${kPlaces[0].slug}');
      await _settle(t, 4);
      router.push('/places/${kPlaces[1].slug}');
      await _settle(t, 4);
      unawaited(
        showDialog<void>(
          context: router.routerDelegate.navigatorKey.currentContext!,
          builder: (_) => const AlertDialog(content: Text('حوار فوق الصفحة')),
        ),
      );
      await _settle(t, 4);
      expect(find.text('حوار فوق الصفحة'), findsOneWidget, reason: 'control');
      await sessions.single.tools['show_places']!({'query': 'قهوة'});
      sessions.single.onDisconnected!();
      await _settle(t);
      expect(find.text('حوار فوق الصفحة'), findsNothing);
      final where = _locations(t);
      expect(where.last, '/salem');
      expect(where.where((l) => l == '/salem'), hasLength(1));
      expect(
        SalemTranscript.instance.lines.whereType<ChatPlaces>().last.query,
        'قهوة',
      );
      await t.pumpWidget(const SizedBox());
    });
  });
}
