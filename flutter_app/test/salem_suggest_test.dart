// سالم's typing help in the app (9 December), the web's SalemChat mirrored:
// the box grows to three lines (two on a short screen) and has «امسح» (T2);
// a free answer is held 0.4s behind «يدوّر عن «X»…» (T3); suggestions while
// typing, checked to answer (S1); «ما لقيت «X». قصدك:» with one button on a
// near miss (S2); and the starters for the hour, which step aside while the
// suggestions are up (S4). The strings are written out rather than read from
// ChatCopy, so the file is red — not a compile error — against the app as it
// was before them.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/ai/salem_transcript.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/data/answer_order.dart' show AnswerClock;
import 'package:wain/map/wain_map.dart';
import 'package:wain/screens/salem_screen.dart';
import 'package:wain/voice/voice_service.dart';

import 'support.dart';

const AnswerClock _winter7pm = (month: 0, hour: 19);
const AnswerClock _summer1pm = (month: 6, hour: 13);
const _beat = Duration(milliseconds: 400);

Widget _host(AnswerClock clock) {
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => SalemScreen(salemAgentId: '', clock: () => clock),
      ),
      GoRoute(path: '/find', builder: (_, _) => const Text('find')),
    ],
  );
  return MultiProvider(
    providers: [
      ChangeNotifierProvider<AppState>.value(value: AppState.ephemeral()),
      ChangeNotifierProvider<CallController>.value(
        value: testController(sessions: []),
      ),
      ChangeNotifierProvider<VoiceService?>.value(value: null),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      builder: (context, w) =>
          Directionality(textDirection: TextDirection.rtl, child: w!),
    ),
  );
}

Future<void> _pump(
  WidgetTester t, {
  AnswerClock clock = _winter7pm,
  Size size = const Size(390, 844),
}) async {
  t.view.physicalSize = size * 2;
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
  await t.pumpWidget(_host(clock));
  await t.pump();
  await t.pump(const Duration(milliseconds: 400));
}

final _box = find.byKey(const ValueKey('chat-input'));

Future<void> _type(WidgetTester t, String text) async {
  await t.enterText(_box, text);
  await t.pump();
  await t.pump(const Duration(milliseconds: 150));
}

double _boxHeight(WidgetTester t) => t.getSize(_box).height;

EditableTextState _editable(WidgetTester t) =>
    t.state<EditableTextState>(find.byType(EditableText));

void main() {
  setUp(() {
    debugTileUrl = '';
    SalemTranscript.instance.clear();
  });
  tearDown(() => debugTileUrl = null);

  group('T2: the box', () {
    testWidgets('grows past one line and stops at three', (t) async {
      await _pump(t);
      final one = _boxHeight(t);
      await _type(t, 'قهوة ' * 12);
      final grown = _boxHeight(t);
      expect(grown, greaterThan(one + 10), reason: 'a long draft grows it');
      await _type(t, 'قهوة ' * 60);
      final capped = _boxHeight(t);
      await _type(t, 'قهوة ' * 120);
      expect(_boxHeight(t), capped, reason: 'it stops, then scrolls');
      expect(capped, lessThan(one * 3.2), reason: 'three lines at most');
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('two lines at most on a screen under 360 tall', (t) async {
      await _pump(t);
      await _type(t, 'قهوة ' * 120);
      final tall = _boxHeight(t);
      await t.pumpWidget(const SizedBox());
      SalemTranscript.instance.clear();
      await _pump(t, size: const Size(390, 340));
      await _type(t, 'قهوة ' * 120);
      expect(_boxHeight(t), lessThan(tall - 10));
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('«امسح» empties it and keeps the keyboard', (t) async {
      await _pump(t);
      expect(find.byKey(const ValueKey('chat-clear')), findsNothing);
      await t.tap(_box);
      await _type(t, 'قهوة على البحر');
      final clear = find.byKey(const ValueKey('chat-clear'));
      expect(clear, findsOneWidget);
      expect(find.byTooltip('امسح'), findsOneWidget);
      await t.tap(clear);
      await t.pump();
      expect(_editable(t).textEditingValue.text, isEmpty);
      expect(_editable(t).widget.focusNode.hasFocus, isTrue);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('the keyboard\'s send sends once', (t) async {
      await _pump(t);
      await t.enterText(_box, 'قهوة');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      // The box was cleared by the first send, so the second action must carry
      // the same words again, or it would find nothing to send whatever the
      // guard did. The beat is still up, so only the _typing guard can refuse it.
      await t.enterText(_box, 'قهوة');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump(_beat);
      await t.pump(_beat);
      expect(
        SalemTranscript.instance.lines.whereType<ChatText>().where(
          (l) => l.role == 'user',
        ),
        hasLength(1),
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('320×568 with a three-line draft and the keyboard up has no '
        'overflow', (t) async {
      t.view.viewInsets = const FakeViewPadding(bottom: 300 * 2);
      addTearDown(t.view.resetViewInsets);
      await _pump(t, size: const Size(320, 568));
      await _type(t, 'قهوة ' * 40);
      await _type(t, 'قه');
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('T3: «يدوّر عن…»', () {
    testWidgets('a free answer is held 0.4s behind what he is looking for', (
      t,
    ) async {
      await _pump(t);
      await t.enterText(_box, 'هلا، أبي قهوة');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      expect(find.text('يدوّر عن «قهوة»…'), findsOneWidget);
      expect(find.byKey(const ValueKey('chat-places')), findsNothing);
      await t.pump(_beat);
      await t.pump();
      expect(find.text('يدوّر عن «قهوة»…'), findsNothing);
      expect(find.byKey(const ValueKey('chat-places')), findsWidgets);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('not for a message that is not a search', (t) async {
      await _pump(t);
      await t.enterText(_box, 'شكراً');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      expect(find.textContaining('يدوّر عن'), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('not under reduced motion: the answer is drawn at once', (
      t,
    ) async {
      t.platformDispatcher.accessibilityFeaturesTestValue =
          const FakeAccessibilityFeatures(disableAnimations: true);
      addTearDown(t.platformDispatcher.clearAccessibilityFeaturesTestValue);
      await _pump(t);
      await t.enterText(_box, 'قهوة');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      expect(find.textContaining('يدوّر عن'), findsNothing);
      expect(find.byKey(const ValueKey('chat-places')), findsWidgets);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('S1: suggestions while typing', () {
    testWidgets('«قه» offers «قهوة»; a tap sends it and empties the box', (
      t,
    ) async {
      await _pump(t);
      await _type(t, 'قه');
      final chip = find.byKey(const ValueKey('chat-suggest-قهوة'));
      expect(chip, findsOneWidget);
      expect(
        find.byKey(const ValueKey('chat-starters')),
        findsNothing,
        reason: 'the starters step aside while suggestions are up',
      );
      await t.tap(chip);
      await t.pump();
      await t.pump(_beat);
      expect(_editable(t).textEditingValue.text, isEmpty);
      expect(
        SalemTranscript.instance.lines.whereType<ChatText>().any(
          (l) => l.role == 'user' && l.text == 'قهوة',
        ),
        isTrue,
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('a word that finds nothing offers nothing', (t) async {
      await _pump(t);
      await _type(t, 'زززز');
      expect(find.byKey(const ValueKey('chat-suggest')), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('no suggestion row under 360 tall', (t) async {
      await _pump(t, size: const Size(390, 340));
      await _type(t, 'قه');
      expect(find.byKey(const ValueKey('chat-suggest')), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('no overflow at 320 with the keyboard up', (t) async {
      t.view.viewInsets = const FakeViewPadding(bottom: 260 * 2);
      addTearDown(t.view.resetViewInsets);
      await _pump(t, size: const Size(320, 640));
      await _type(t, 'سو');
      expect(find.byKey(const ValueKey('chat-suggest')), findsOneWidget);
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('S2: «قصدك:»', () {
    testWidgets('«ترات» offers «تراث», and the button sends it', (t) async {
      await _pump(t);
      await t.enterText(_box, 'ترات');
      await t.testTextInput.receiveAction(TextInputAction.send);
      await t.pump();
      await t.pump(_beat);
      await t.pump();
      expect(find.text('ما لقيت «ترات». قصدك:'), findsOneWidget);
      final button = find.byKey(const ValueKey('chat-meant-تراث'));
      expect(button, findsOneWidget);
      await t.tap(button);
      await t.pump();
      await t.pump(_beat);
      await t.pump();
      expect(
        SalemTranscript.instance.lines.whereType<ChatText>().any(
          (l) => l.role == 'user' && l.text == 'تراث',
        ),
        isTrue,
      );
      expect(find.byKey(const ValueKey('chat-places')), findsWidgets);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('S4: starters for the hour', () {
    testWidgets('a summer noon offers «غدا»', (t) async {
      await _pump(t, clock: _summer1pm);
      expect(find.byKey(const ValueKey('chat-starters-غدا')), findsOneWidget);
      expect(find.text('جرّب تسأل:'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('a winter evening offers the web\'s four, and a tap asks', (
      t,
    ) async {
      await _pump(t);
      for (final q in const [
        'قهوة هادية',
        'عشا على البحر',
        'طلعة مع العيال',
        'شي رخيص',
      ]) {
        expect(
          find.byKey(ValueKey('chat-starters-$q')),
          findsOneWidget,
          reason: q,
        );
      }
      await t.tap(find.byKey(const ValueKey('chat-starters-قهوة هادية')));
      await t.pump();
      await t.pump(_beat);
      await t.pump();
      expect(find.byKey(const ValueKey('chat-places')), findsWidgets);
      expect(
        find.byKey(const ValueKey('chat-starters')),
        findsNothing,
        reason: 'they leave with the first answer',
      );
      await t.pumpWidget(const SizedBox());
    });
  });
}
