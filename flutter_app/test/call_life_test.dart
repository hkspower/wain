// A call that behaves like a phone call: it can be put away and brought back,
// back acts on the call rather than the page under it, and it is kept alive
// (screen awake, Android's foreground service) for exactly as long as it runs.
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/ai/config.dart';
import 'package:wain/ai/salem_transcript.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/main.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/screens/place_detail_screen.dart';
import 'package:wain/screens/salem_screen.dart';
import 'package:wain/theme/app_theme.dart';

import 'support.dart';

/// Every label in the semantics tree as a screen reader would meet it.
Set<String> _spokenLabels(WidgetTester t) {
  final out = <String>{};
  void walk(SemanticsNode n) {
    if (n.label.isNotEmpty) out.add(n.label);
    n.visitChildren((c) {
      walk(c);
      return true;
    });
  }

  // The implicit view's owner, as Flutter's own semantics_tester reads it.
  // ignore: deprecated_member_use
  final root = t.binding.pipelineOwner.semanticsOwner?.rootSemanticsNode;
  if (root != null) walk(root);
  return out;
}

/// What each announced region says: the label of every node flagged as a
/// live region, which is what TalkBack and VoiceOver speak when it changes.
List<String> _announced(WidgetTester t) {
  final out = <String>[];
  void walk(SemanticsNode n) {
    if (n.flagsCollection.isLiveRegion) out.add(n.label);
    n.visitChildren((c) {
      walk(c);
      return true;
    });
  }

  // ignore: deprecated_member_use
  final root = t.binding.pipelineOwner.semanticsOwner?.rootSemanticsNode;
  if (root != null) walk(root);
  return out;
}

void main() {
  // Widget tests draw every glyph as a square unless the app's face is loaded,
  // and at that width his four-letter name overflowed the call bar by 6px that
  // no phone draws. The bar is measured in the face a phone shows.
  setUpAll(() async {
    final loader = FontLoader(kFontFamily);
    for (final w in const ['Regular', 'SemiBold', 'Bold']) {
      loader.addFont(rootBundle.load('assets/fonts/Rubik-$w.ttf'));
    }
    await loader.load();
  });

  group('kept alive for exactly as long as the call runs', () {
    test(
      'started once the microphone is granted, stopped on hang-up',
      () async {
        final sessions = <FakeSession>[];
        final keep = FakeKeepAlive();
        final c = testController(sessions: sessions, keepAlive: keep);
        await c.start();
        expect(keep.log, ['start']);
        sessions.single.onConnected!();
        await c.hangUp();
        expect(keep.log, ['start', 'stop']);
        c.dispose();
        expect(keep.log, ['start', 'stop'], reason: 'not stopped twice');
      },
    );

    test('never started when the microphone is refused', () async {
      final keep = FakeKeepAlive();
      final c = testController(
        sessions: [],
        keepAlive: keep,
        mic: () async => MicResult.denied,
      );
      await c.start();
      expect(c.phase, CallPhase.failed);
      expect(keep.log, isEmpty);
      c.dispose();
    });

    test('the free call keeps the screen awake and nothing more; an agent call '
        'names whoever it is with', () async {
      // The free call used to start the Android service too — two
      // permission dialogs over a twenty-second call in front — and the
      // notification said «مكالمة مع شوق» over his calls (14 October).
      final sessions = <FakeSession>[];
      final keep = FakeKeepAlive();
      final c = testController(sessions: sessions, keepAlive: keep);
      await c.start(persona: CallPersona.salem); // no Salem agent: free
      expect(sessions.single.local, isTrue);
      expect(keep.starts.single, (
        title: salemCallCopy.callTitle,
        background: false,
      ));
      await c.hangUp();

      await c.start();
      expect(sessions.last.local, isFalse);
      expect(keep.starts.last, (
        title: shouqCallCopy.callTitle,
        background: true,
      ));
      expect(keep.starts.last.title, isNot(contains('سالم')));
      c.dispose();
    });

    test(
      'stopped when she hangs up, the line drops, or dialling fails',
      () async {
        for (final end in ['disconnect', 'error-ringing', 'dispose']) {
          final sessions = <FakeSession>[];
          final keep = FakeKeepAlive();
          final c = testController(sessions: sessions, keepAlive: keep);
          await c.start();
          switch (end) {
            case 'disconnect':
              sessions.single.onConnected!();
              sessions.single.onDisconnected!();
            case 'error-ringing':
              sessions.single.onError!('refused');
            case 'dispose':
              c.dispose();
          }
          expect(keep.running, isFalse, reason: end);
          if (end != 'dispose') c.dispose();
        }
      },
    );
  });

  group('the sheet can be put away', () {
    test('minimise keeps the call; restore brings the sheet back', () async {
      final sessions = <FakeSession>[];
      final c = testController(sessions: sessions);
      await c.start();
      sessions.single.onConnected!();
      c.minimise();
      expect(c.minimised, isTrue);
      expect(
        c.phase,
        CallPhase.live,
        reason: 'putting it away is not hanging up',
      );
      c.restore();
      expect(c.sheetOpen, isTrue);
      c.dispose();
    });

    test('a call that ends while put away opens its sheet to say so', () async {
      final sessions = <FakeSession>[];
      final c = testController(sessions: sessions);
      await c.start();
      sessions.single.onConnected!();
      c.minimise();
      sessions.single.onDisconnected!();
      expect(c.sheetOpen, isTrue);
      expect(c.phase, CallPhase.ended);
      c.dispose();
    });

    test('a microphone blocked for good says where to fix it', () async {
      final c = testController(
        sessions: [],
        mic: () async => MicResult.blocked,
      );
      await c.start();
      expect(c.error, CallCopy.micBlocked);
      c.dispose();
    });
  });

  group('in the app', () {
    Future<List<FakeSession>> placeCall(
      WidgetTester t,
      FakeKeepAlive keep, {
      CallPersona persona = CallPersona.shouq,
      bool connected = true,
      String salemAgentId = 'agent_salem_test',
      Size size = const Size(390, 844),
    }) async {
      final sessions = <FakeSession>[];
      t.view.physicalSize = size * 2;
      t.view.devicePixelRatio = 2;
      addTearDown(t.view.reset);
      await t.pumpWidget(
        WainApp(
          state: AppState.ephemeral(),
          sessionFactory: ({required bool local}) {
            final s = FakeSession()..local = local;
            sessions.add(s);
            return s;
          },
          checkMic: () async => MicResult.ok,
          keepAlive: keep,
          shouqAgentId: 'agent_test',
          salemAgentId: salemAgentId,
        ),
      );
      await t.pump(const Duration(milliseconds: 300));
      final c = read<CallController>(t, find.byType(Scaffold));
      await c.start(persona: persona);
      await t.pump();
      if (connected) {
        sessions.single.onConnected!();
        await t.pump(const Duration(milliseconds: 100));
      }
      return sessions;
    }

    /// The sheet's own words, so the rest of the app (the Home dial, the bar)
    /// cannot satisfy a check about the sheet.
    Finder inSheet(Finder f) => find.descendant(
      of: find.byKey(const ValueKey('call-sheet')),
      matching: f,
    );

    String faceAsset(WidgetTester t) {
      final box = t.widget<Container>(find.byKey(const ValueKey('call-face')));
      final image = (box.decoration! as BoxDecoration).image!.image;
      return (image as AssetImage).assetName;
    }

    // 14 October: each persona's sheet says its own name, greeting and picture,
    // and the other's name appears nowhere on it.
    testWidgets(
      'his sheet is his: his name, his greeting and face, no word of hers',
      (t) async {
        await placeCall(
          t,
          FakeKeepAlive(),
          persona: CallPersona.salem,
          connected: false,
        );
        expect(inSheet(find.text('سالم')), findsOneWidget);
        expect(inSheet(find.text(kSalemGreeting)), findsOneWidget);
        expect(inSheet(find.text(CallCopy.greeting)), findsNothing);
        expect(inSheet(find.textContaining('شوق')), findsNothing);
        expect(faceAsset(t), 'assets/img/salem-face.jpg');
        expect(
          inSheet(find.text(salemCallCopy.micNote)),
          findsOneWidget,
          reason: 'the microphone note names him, in the masculine',
        );
        await t.pumpWidget(const SizedBox());
      },
    );

    testWidgets('her sheet is hers: her name and greeting, no word of his', (
      t,
    ) async {
      await placeCall(t, FakeKeepAlive(), connected: false);
      expect(inSheet(find.text('شوق')), findsOneWidget);
      expect(inSheet(find.text(CallCopy.greeting)), findsOneWidget);
      expect(inSheet(find.textContaining('سالم')), findsNothing);
      expect(faceAsset(t), 'assets/img/shouq-face.jpg');
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('while he speaks the status says so in his name', (t) async {
      final sessions = await placeCall(
        t,
        FakeKeepAlive(),
        persona: CallPersona.salem,
      );
      sessions.single.onSpeaking!(true);
      await t.pump(const Duration(milliseconds: 100));
      expect(inSheet(find.text(salemCallCopy.answering)), findsOneWidget);
      expect(inSheet(find.text(CallCopy.answering)), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    // The web's sheet since 1 October: on an agent call she speaks first (her
    // greeting), so «قول وش تبي…» told the caller to talk over her. It says
    // the line is open and asks for nothing. The app's sheet still asked.
    testWidgets('an agent call\'s sheet says the line is open, in her words '
        'or his, and does not ask the caller to talk over the greeting', (
      t,
    ) async {
      for (final persona in CallPersona.values) {
        final sessions = await placeCall(t, FakeKeepAlive(), persona: persona);
        final copy = persona.copy;
        expect(sessions.single.local, isFalse, reason: persona.name);
        expect(inSheet(find.text(copy.onTheLine)), findsOneWidget);
        expect(inSheet(find.text(CallCopy.listening)), findsNothing);
        // The examples stay under it, as on the web's sheet.
        expect(inSheet(find.text(CallCopy.listeningExamples)), findsOneWidget);
        sessions.single.onSpeaking!(true);
        await t.pump(const Duration(milliseconds: 100));
        expect(
          inSheet(find.text(copy.onTheLine)),
          findsOneWidget,
          reason: 'the same while the agent speaks',
        );
        await t.pumpWidget(const SizedBox());
      }
      expect(shouqCallCopy.onTheLine, contains('كلّمها'));
      expect(salemCallCopy.onTheLine, contains('كلّمه عادي'));
    });

    testWidgets('the free call still asks: it is the caller who speaks first', (
      t,
    ) async {
      final sessions = await placeCall(
        t,
        FakeKeepAlive(),
        persona: CallPersona.salem,
        salemAgentId: '',
      );
      expect(sessions.single.local, isTrue);
      expect(inSheet(find.text(CallCopy.listening)), findsOneWidget);
      expect(inSheet(find.text(salemCallCopy.onTheLine)), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    // 11 November. With the two names, what she did takes a second line, and
    // on the smallest phone the suite lays out (320×568) the sheet's column
    // was then 15px taller than the screen: a RenderFlex overflow, measured.
    // The web's sheet has `overflow-y-auto` as «the safety net for a short
    // screen»; the app's scrolls the same way now, and only when it must.
    testWidgets('on a short phone the sheet scrolls instead of running off '
        'the screen, and «إنهاء» stays under a thumb', (t) async {
      const size = Size(320, 568);
      final sessions = await placeCall(t, FakeKeepAlive(), size: size);
      await sessions.single.tools['show_places']!({'query': 'قهوة'});
      await t.pump(const Duration(milliseconds: 300));
      final c = read<CallController>(t, find.byType(Scaffold));
      expect(c.lastAction, contains('، '), reason: 'two names: two lines');
      expect(t.takeException(), isNull, reason: 'no overflow');
      final hangUp = t.getRect(find.byKey(const ValueKey('call-hangup')));
      expect(hangUp.bottom, lessThanOrEqualTo(size.height));
      // The same while she speaks, when the ring round her face grows.
      sessions.single.onSpeaking!(true);
      for (var i = 0; i < 8; i++) {
        await t.pump(const Duration(milliseconds: 150));
        expect(t.takeException(), isNull, reason: 'speaking, frame $i');
      }
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      expect(c.phase, CallPhase.ended);
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('the sheet has no voice switch, on her call or his', (t) async {
      for (final persona in CallPersona.values) {
        await placeCall(t, FakeKeepAlive(), persona: persona);
        expect(
          find.byKey(const ValueKey('call-switch-voice')),
          findsNothing,
          reason: persona.name,
        );
        expect(find.text('بصوت سالم'), findsNothing, reason: persona.name);
        expect(find.text('بصوت شوق'), findsNothing, reason: persona.name);
        expect(find.byKey(const ValueKey('call-hangup')), findsOneWidget);
        await t.pumpWidget(const SizedBox());
      }
    });

    testWidgets('minimised, his bar carries his name', (t) async {
      await placeCall(t, FakeKeepAlive(), persona: CallPersona.salem);
      await t.tap(find.byKey(const ValueKey('call-minimise')));
      await t.pump(const Duration(milliseconds: 100));
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('call-bar')),
          matching: find.textContaining('سالم ·'),
        ),
        findsOneWidget,
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('«اتصل مرة ثانية» redials the same person', (t) async {
      final sessions = await placeCall(
        t,
        FakeKeepAlive(),
        persona: CallPersona.salem,
      );
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      await t.tap(find.byKey(const ValueKey('call-again')));
      await t.pump(const Duration(milliseconds: 100));
      expect(sessions, hasLength(2));
      expect(
        sessions.last.startedAgent,
        'agent_salem_test',
        reason: 'not her agent by default',
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('his finished call offers no hand-over to his own chat', (
      t,
    ) async {
      final sessions = await placeCall(
        t,
        FakeKeepAlive(),
        persona: CallPersona.salem,
      );
      await sessions.single.tools['show_places']!({'query': 'بحر'});
      await t.pump(const Duration(milliseconds: 300));
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      expect(find.byKey(const ValueKey('call-again')), findsOneWidget);
      expect(
        find.byKey(const ValueKey('call-to-salem')),
        findsNothing,
        reason: 'the hand-over says «من مكالمتك مع شوق»',
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets(
      'Android back puts a live call away instead of acting on the page',
      (t) async {
        await placeCall(t, FakeKeepAlive());
        expect(find.byKey(const ValueKey('call-sheet')), findsOneWidget);
        await t.binding.handlePopRoute();
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('call-sheet')), findsNothing);
        expect(find.byKey(const ValueKey('call-bar')), findsOneWidget);
        expect(find.text('إلى وين؟'), findsOneWidget, reason: 'still on Home');

        await t.tap(find.byKey(const ValueKey('call-bar')));
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('call-sheet')), findsOneWidget);
        await t.pumpWidget(const SizedBox());
      },
    );

    testWidgets(
      'the last screen hands her search to سالم, saying it came from the call',
      (t) async {
        // 7 October: switching from her call to his chat used to mean
        // starting over — the last screen offered another call and nothing
        // else, and سالم knew nothing of what she had found.
        SalemTranscript.instance.clear();
        final sessions = await placeCall(t, FakeKeepAlive());
        await sessions.single.tools['show_places']!({'query': 'بحر'});
        await t.pump(const Duration(milliseconds: 300));
        await t.tap(find.byKey(const ValueKey('call-hangup')));
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('call-to-salem')), findsOneWidget);
        await t.tap(find.byKey(const ValueKey('call-to-salem')));
        for (var i = 0; i < 6; i++) {
          await t.pump(const Duration(milliseconds: 100));
        }
        expect(find.byKey(const ValueKey('call-sheet')), findsNothing);
        // Asked once, as the visitor's own words, and out of his tab's address
        // the moment it was (23 December).
        expect(find.byType(SalemScreen), findsOneWidget);
        final lines = SalemTranscript.instance.lines.whereType<ChatText>();
        expect(
          [
            for (final l in lines)
              if (l.role == 'user') l.text,
          ],
          ['بحر'],
        );
        expect(
          [
            for (final l in lines)
              if (l.role == 'system') l.text,
          ],
          ['${ChatCopy.fromCall}: «بحر»'],
        );
        await t.pumpWidget(const SizedBox());
      },
    );

    testWidgets('a call that searched nothing offers no hand-over', (t) async {
      await placeCall(t, FakeKeepAlive());
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      expect(find.byKey(const ValueKey('call-again')), findsOneWidget);
      expect(find.byKey(const ValueKey('call-to-salem')), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    // 14 October, the call-centre scan.
    testWidgets(
      'a phone that cannot listen offers Settings and «اكتب لسالم», which '
      'lands on his chat',
      (t) async {
        // «جوالك ما يقدر يسمعك» was a sentence with no button: the speech
        // permission is its own switch in Settings on iOS, and typing the
        // same question to سالم answers it.
        final sessions = await placeCall(
          t,
          FakeKeepAlive(),
          persona: CallPersona.salem,
          salemAgentId: '',
          connected: false,
        );
        expect(sessions.single.local, isTrue, reason: 'the free call');
        sessions.single.onError!('unavailable');
        await t.pump(const Duration(milliseconds: 100));
        expect(inSheet(find.text(CallCopy.speechUnavailable)), findsOneWidget);
        expect(
          find.byKey(const ValueKey('call-open-settings')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey('call-type-salem')), findsOneWidget);
        await t.tap(find.byKey(const ValueKey('call-type-salem')));
        for (var i = 0; i < 6; i++) {
          await t.pump(const Duration(milliseconds: 100));
        }
        expect(find.byKey(const ValueKey('call-sheet')), findsNothing);
        expect(find.byType(SalemScreen), findsOneWidget);
        expect(t.takeException(), isNull);
        await t.pumpWidget(const SizedBox());
      },
    );

    testWidgets(
      'the last screen offers «رسّلها للربع» for the place the call opened, '
      'at its share panel',
      (t) async {
        debugTileUrl = '';
        addTearDown(() => debugTileUrl = null);
        final sessions = await placeCall(t, FakeKeepAlive());
        await sessions.single.tools['open_place']!({'slug': 'kuwait-towers'});
        await t.pump(const Duration(milliseconds: 300));
        await t.tap(find.byKey(const ValueKey('call-hangup')));
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('call-share-last')), findsOneWidget);
        expect(inSheet(find.text(CallCopy.shareLast)), findsOneWidget);
        await t.tap(find.byKey(const ValueKey('call-share-last')));
        for (var i = 0; i < 6; i++) {
          await t.pump(const Duration(milliseconds: 100));
        }
        expect(find.byKey(const ValueKey('call-sheet')), findsNothing);
        final page = t.widget<PlaceDetailScreen>(
          find.byType(PlaceDetailScreen),
        );
        expect(page.place.slug, 'kuwait-towers');
        expect(page.share, isTrue, reason: 'opened at its share panel');
        expect(t.takeException(), isNull);
        await t.pumpWidget(const SizedBox());
      },
    );

    testWidgets('a call that opened nothing offers no share', (t) async {
      await placeCall(t, FakeKeepAlive());
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      expect(find.byKey(const ValueKey('call-share-last')), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    // review app-calls-3: the minimise button and the call bar wrap their
    // controls in excludeSemantics, which removed the tap they carried, so a
    // screen reader could neither minimise the call nor bring it back.
    testWidgets('a screen reader can minimise the call and bring it back', (
      t,
    ) async {
      final handle = t.ensureSemantics();
      await placeCall(t, FakeKeepAlive());
      final minimise = t.getSemantics(find.bySemanticsLabel(CallCopy.minimise));
      expect(
        minimise.getSemanticsData().hasAction(SemanticsAction.tap),
        isTrue,
        reason: 'minimise is announced and can be activated',
      );
      await t.tap(find.byKey(const ValueKey('call-minimise')));
      await t.pump(const Duration(milliseconds: 100));
      final bar = t.getSemantics(
        find.bySemanticsLabel(RegExp(CallCopy.backToCall)),
      );
      expect(
        bar.getSemanticsData().hasAction(SemanticsAction.tap),
        isTrue,
        reason: 'the call bar can be activated to bring the call back',
      );
      handle.dispose();
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('the sheet covers the page for a screen reader too', (t) async {
      // TalkBack walked the Home page under a sheet drawn over it.
      final handle = t.ensureSemantics();
      await placeCall(t, FakeKeepAlive(), connected: false);
      expect(find.text('إلى وين؟'), findsOneWidget, reason: 'Home is under it');
      expect(
        _spokenLabels(t).where((l) => l.contains('إلى وين')),
        isEmpty,
        reason: 'but a screen reader cannot reach it',
      );
      expect(
        _spokenLabels(t).where((l) => l.contains(CallCopy.hangUp)),
        isNotEmpty,
        reason: 'the sheet itself is read',
      );
      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      await t.tap(find.byKey(const ValueKey('call-close')));
      await t.pump(const Duration(milliseconds: 100));
      expect(
        _spokenLabels(t).where((l) => l.contains('إلى وين')),
        isNotEmpty,
        reason: 'the page is back once the sheet is gone',
      );
      handle.dispose();
      await t.pumpWidget(const SizedBox());
    });

    // 11 November, measured here for the first time (Flutter was not
    // installed before): the sheet's header says the stopwatch sits OUTSIDE
    // the announced region, and in the tree as built it sat inside it. The
    // region's flag was on a widget with no node of its own, so it merged up
    // into the sheet's node, whose label is every word on the sheet — «مركز
    // اتصال وين · متصل · ٠٠:٠٠ · شوق · …». The announced text therefore
    // changed with every tick of the clock and every word the free call
    // heard.
    testWidgets('the announced regions are the phase word and what she did, '
        'each alone: not the clock, not the rest of the sheet', (t) async {
      final handle = t.ensureSemantics();
      final sessions = await placeCall(t, FakeKeepAlive());
      expect(find.byKey(const ValueKey('call-clock')), findsOneWidget);
      expect(_announced(t), [CallCopy.onCall]);

      await sessions.single.tools['show_places']!({'query': 'بحر'});
      await t.pump(const Duration(milliseconds: 300));
      final c = read<CallController>(t, find.byType(Scaffold));
      expect(_announced(t), [CallCopy.onCall, c.lastAction]);
      expect(
        _announced(t).where((l) => l.contains('٠٠:')),
        isEmpty,
        reason: 'the stopwatch is seen, never announced',
      );
      handle.dispose();
      await t.pumpWidget(const SizedBox());
    });

    // And the phase word itself: on an agent call it changes with every
    // turn, so a screen reader said «شوق ترد…» each time she started speaking
    // and «متصل» each time she stopped — turn-taking read out over her own
    // voice, twice a turn. The web took the same thing out of its announced
    // status on 23 September.
    testWidgets('on an agent call a screen reader is told the call is '
        'connected, not each time she speaks', (t) async {
      final handle = t.ensureSemantics();
      final sessions = await placeCall(t, FakeKeepAlive(), connected: false);
      expect(_announced(t), [CallCopy.ringing]);
      sessions.single.onConnected!();
      await t.pump(const Duration(milliseconds: 100));
      expect(_announced(t), [CallCopy.onCall]);

      sessions.single.onSpeaking!(true);
      await t.pump(const Duration(milliseconds: 100));
      expect(
        inSheet(find.text(CallCopy.answering)),
        findsOneWidget,
        reason: 'the word on screen still follows her',
      );
      expect(_announced(t), [
        CallCopy.onCall,
      ], reason: 'and is not read out over her voice');
      sessions.single.onSpeaking!(false);
      await t.pump(const Duration(milliseconds: 100));
      expect(_announced(t), [CallCopy.onCall]);

      await t.tap(find.byKey(const ValueKey('call-hangup')));
      await t.pump(const Duration(milliseconds: 100));
      expect(_announced(t), [CallCopy.ended], reason: 'the end is news');
      handle.dispose();
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('the free call still announces its one answer', (t) async {
      // It reaches «يرد…» once, as the answer goes up — the web announces
      // exactly that, in its free call only.
      final handle = t.ensureSemantics();
      final sessions = await placeCall(
        t,
        FakeKeepAlive(),
        persona: CallPersona.salem,
        salemAgentId: '',
      );
      expect(sessions.single.local, isTrue);
      expect(_announced(t), [CallCopy.onCall]);
      sessions.single.onSpeaking!(true);
      await t.pump(const Duration(milliseconds: 100));
      expect(_announced(t), [salemCallCopy.answering]);
      handle.dispose();
      await t.pumpWidget(const SizedBox());
    });

    testWidgets(
      'the sheet has its own put-away button, and back closes a finished call',
      (t) async {
        await placeCall(t, FakeKeepAlive());
        await t.tap(find.byKey(const ValueKey('call-minimise')));
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('call-bar')), findsOneWidget);

        await t.tap(find.byKey(const ValueKey('call-bar')));
        await t.pump(const Duration(milliseconds: 100));
        await t.tap(find.byKey(const ValueKey('call-hangup')));
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('call-again')), findsOneWidget);
        await t.binding.handlePopRoute();
        await t.pump(const Duration(milliseconds: 100));
        expect(find.byKey(const ValueKey('call-sheet')), findsNothing);
        expect(find.text('إلى وين؟'), findsOneWidget);
        await t.pumpWidget(const SizedBox());
      },
    );
  });
}
