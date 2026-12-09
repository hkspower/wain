// The free call (lib/ai/local_session.dart) through the real controller, with
// a fake recogniser standing in for the phone's speech service. The live app
// is the free build since 2 October: no agent, no ElevenLabs, no credits.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/ai/config.dart';
import 'package:wain/ai/local_session.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/places.g.dart';

class FakeRecognizer implements Recognizer {
  FakeRecognizer({
    this.available = true,
    this.locales = const ['en_US', 'ar_KW', 'ar_SA'],
  });
  final bool available;
  final List<String> locales;
  void Function(String words, bool isFinal)? say;
  void Function(String error)? fail;
  String? locale;
  bool stopped = false;

  /// Holds `listen` open: the microphone is still being asked for.
  Completer<void>? hold;

  @override
  Future<bool> init({required void Function(String error) onError}) async {
    fail = onError;
    return available;
  }

  @override
  Future<List<String>> localeIds() async => locales;

  @override
  Future<void> listen({
    required String? localeId,
    required void Function(String words, bool isFinal) onWords,
  }) async {
    locale = localeId;
    say = onWords;
    await hold?.future;
  }

  @override
  Future<void> stop() async => stopped = true;
}

/// The plugin as it really behaves: one per process, and `initialize` keeps
/// the FIRST handler it was given for ever (speech_to_text 7.5.0).
class PluginLikeEngine implements SpeechEngine {
  PluginLikeEngine({this.throws = false});
  final bool throws;
  void Function(String)? _first;
  void Function(String words, bool isFinal)? say;

  @override
  Future<bool> initialize({
    required void Function(String error) onError,
  }) async {
    if (throws) throw Exception('recognizerNotAvailable');
    _first ??= onError;
    return true;
  }

  void emitError(String e) => _first?.call(e);

  @override
  Future<List<String>> localeIds() async => ['ar_SA'];

  @override
  Future<void> listen({
    required String? localeId,
    required void Function(String words, bool isFinal) onWords,
  }) async => say = onWords;

  @override
  Future<void> stop() async {}
}

void main() {
  late List<String> went;
  late List<String> answered;

  CallController controllerWith(
    Recognizer rec, {
    Recognizer Function()? fresh,
    Duration maxListen = const Duration(seconds: 20),
    Duration silenceFor = const Duration(seconds: 8),
    Duration answerDelay = const Duration(milliseconds: 10),
  }) {
    late CallController c;
    c = CallController(
      sessionFactory: ({required bool local}) => LocalSession(
        recognizer: fresh?.call() ?? rec,
        maxListen: maxListen,
        silenceFor: silenceFor,
        onHeard: (w) => c.hear(w),
        onAnswered: answered.add,
        answerDelay: answerDelay,
      ),
      places: kPlaces,
      indexOf: () => searchIndex,
      navigate: went.add,
    );
    return c;
  }

  setUp(() {
    went = [];
    answered = [];
  });

  test(
    'a free call needs no agent: it listens, searches, and gets out of the way',
    () async {
      expect(kAgentId, '', reason: 'the default build is the free one');
      final rec = FakeRecognizer();
      final c = controllerWith(rec);
      await c.start();
      expect(
        c.phase,
        CallPhase.live,
        reason: 'listening, not «failed — no agent»',
      );
      expect(rec.locale, 'ar_KW');

      rec.say!('قه', false);
      expect(c.heard, 'قه', reason: 'the words show as they arrive');
      rec.say!('قهوة', true);
      await Future<void>.delayed(Duration.zero);
      expect(c.phase, CallPhase.answering);
      expect(
        went.single,
        startsWith('/search?q='),
        reason: 'the answer is the search screen',
      );
      expect(Uri.parse(went.single).queryParameters['q'], 'قهوة');
      expect(answered, ['قهوة'], reason: 'the spoken answer is switched on');

      await Future<void>.delayed(const Duration(milliseconds: 30));
      expect(c.phase, CallPhase.idle);
      expect(
        c.sheetOpen,
        isFalse,
        reason: 'the sheet steps aside for the results',
      );
      c.dispose();
    },
  );

  // 14 October: a Salem call with no Salem agent is the same free call, under
  // his name — it must not wait for, or reach for, her agent.
  // And answers in HIS chat (2 December). It went to /search, which dropped
  // his chat from the stack, and her answer card answered a question asked of
  // him; the web answers it in his chat. The chat takes it when the sheet
  // steps aside, as the web hands it over when its sheet does.
  test('a Salem call with no Salem agent is the free call, and answers in his '
      'chat', () async {
    final rec = FakeRecognizer();
    final c = controllerWith(rec);
    await c.start(persona: CallPersona.salem);
    expect(c.persona, CallPersona.salem);
    expect(c.phase, CallPhase.live, reason: 'listening, not «failed»');
    rec.say!('قهوة', true);
    await Future<void>.delayed(Duration.zero);
    expect(went, isEmpty, reason: 'nothing moves under the sheet');
    await Future<void>.delayed(const Duration(milliseconds: 30));
    expect(went, ['/salem'], reason: 'his chat, not her search card');
    expect(answered, ['قهوة']);
    c.dispose();
  });

  test('heard nothing: «ما سمعناك», not a silent end', () async {
    final rec = FakeRecognizer();
    final c = controllerWith(rec);
    await c.start();
    rec.say!('', true);
    await Future<void>.delayed(Duration.zero);
    expect(c.phase, CallPhase.failed);
    expect(c.error, CallCopy.noSpeech);
    expect(went, isEmpty);
    c.dispose();
  });

  test('no speech service on the phone: said, with the way on', () async {
    final c = controllerWith(FakeRecognizer(available: false));
    await c.start();
    expect(c.phase, CallPhase.failed);
    expect(c.error, CallCopy.speechUnavailable);
    c.dispose();
  });

  // 3 October, from a phone: «she doesn't hear me or answer».
  group('what a real phone does', () {
    test(
      'a second call hears its own errors (the plugin keeps the first handler)',
      () async {
        final engine = PluginLikeEngine();
        final c = controllerWith(
          FakeRecognizer(),
          fresh: () => DeviceRecognizer(engine),
        );
        await c.start();
        engine.say!('قهوة', true);
        await Future<void>.delayed(const Duration(milliseconds: 30));
        expect(c.phase, CallPhase.idle, reason: 'the first call answered');

        await c.start();
        expect(c.phase, CallPhase.live);
        engine.emitError('error_no_match');
        await Future<void>.delayed(Duration.zero);
        expect(
          c.phase,
          CallPhase.failed,
          reason: 'the error reaches THIS call, not the first one',
        );
        expect(c.error, CallCopy.noSpeech);
        c.dispose();
      },
    );

    test(
      'silence on Android arrives as an error, and is said as silence',
      () async {
        final rec = FakeRecognizer();
        final c = controllerWith(rec);
        await c.start();
        expect(c.phase, CallPhase.live);
        rec.fail!('error_speech_timeout');
        await Future<void>.delayed(Duration.zero);
        expect(c.phase, CallPhase.failed);
        expect(c.error, CallCopy.noSpeech, reason: 'not «انتهت المكالمة»');
        c.dispose();
      },
    );

    test(
      'any other recogniser failure while live is said, not «ended»',
      () async {
        final rec = FakeRecognizer();
        final c = controllerWith(rec);
        await c.start();
        rec.fail!('error_language_unavailable');
        await Future<void>.delayed(Duration.zero);
        expect(c.phase, CallPhase.failed);
        expect(c.error, CallCopy.speechUnavailable);
        c.dispose();
      },
    );

    test('a phone with no recogniser at all (it throws) is told so', () async {
      final c = controllerWith(
        FakeRecognizer(),
        fresh: () => DeviceRecognizer(PluginLikeEngine(throws: true)),
      );
      await c.start();
      expect(c.phase, CallPhase.failed);
      expect(c.error, CallCopy.speechUnavailable, reason: 'not callFailed');
      c.dispose();
    });

    test('a call that hears nothing at all still ends, and says so', () async {
      final rec = FakeRecognizer();
      final c = controllerWith(
        rec,
        maxListen: const Duration(milliseconds: 40),
      );
      await c.start();
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(rec.stopped, isTrue);
      expect(c.phase, CallPhase.failed);
      expect(c.error, CallCopy.noSpeech);
      c.dispose();
    });

    test('the locale is one the phone has', () {
      expect(pickLocale(['en_US', 'ar_KW']), 'ar_KW');
      expect(
        pickLocale(['ar-SA', 'en-US']),
        'ar-SA',
        reason: 'Apple names it with a hyphen',
      );
      expect(
        pickLocale(['ar_EG', 'fr_FR']),
        'ar_EG',
        reason: 'any Arabic beats none',
      );
      expect(pickLocale(['en_US']), isNull, reason: 'else the phone\'s own');
    });
  });

  // 14 October, the call-centre scan: what the free call says, and when.
  group('honest about its own timing', () {
    test('«متصل» only once the recogniser is listening', () async {
      // The sheet said «متصل» as the recogniser was being asked to start —
      // the moment the ring is for.
      final rec = FakeRecognizer()..hold = Completer<void>();
      final c = controllerWith(rec);
      final started = c.start();
      await Future<void>.delayed(Duration.zero);
      expect(
        c.phase,
        CallPhase.ringing,
        reason: 'the microphone is still being opened',
      );
      rec.hold!.complete();
      await started;
      expect(c.phase, CallPhase.live);
      c.dispose();
    });

    test(
      'nothing heard for a while: «ما سمعناك», well before the cap',
      () async {
        // The only end for silence used to be the twenty-second cap or the
        // plugin's own timeout: that long of «متصل» over nothing.
        final rec = FakeRecognizer();
        final c = controllerWith(
          rec,
          silenceFor: const Duration(milliseconds: 40),
        );
        await c.start();
        await Future<void>.delayed(const Duration(milliseconds: 80));
        expect(rec.stopped, isTrue);
        expect(c.phase, CallPhase.failed);
        expect(c.error, CallCopy.noSpeech);
        expect(went, isEmpty);
        c.dispose();
      },
    );

    test('a first word, even a partial one, keeps her listening', () async {
      final rec = FakeRecognizer();
      final c = controllerWith(
        rec,
        silenceFor: const Duration(milliseconds: 40),
      );
      await c.start();
      rec.say!('قه', false);
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(c.phase, CallPhase.live);
      expect(rec.stopped, isFalse);
      c.dispose();
    });

    test(
      'the cap landing while the answer is in flight answers once',
      () async {
        // A final word landing while the cap's answer was still awaiting the
        // search opened /search twice and spoke twice.
        //
        // In that order: the cap first, on a partial word, and the final word
        // after it, while the answer is still up. Until 11 November this sent
        // one final word and nothing else — which answers, cancels the cap
        // before its first await, and so leaves nobody to answer a second
        // time: the test passed with the `answering` guard taken out, the one
        // thing it was written to hold.
        final rec = FakeRecognizer();
        final c = controllerWith(
          rec,
          maxListen: const Duration(milliseconds: 40),
          answerDelay: const Duration(milliseconds: 200),
        );
        await c.start();
        rec.say!('قهوة', false);
        await Future<void>.delayed(const Duration(milliseconds: 60));
        expect(rec.stopped, isTrue, reason: 'the cap has landed');
        expect(went, hasLength(1), reason: 'and answered with what was heard');
        rec.say!('قهوة', true);
        await Future<void>.delayed(const Duration(milliseconds: 30));
        expect(went, hasLength(1), reason: 'one /search, not two');
        expect(answered, ['قهوة'], reason: 'spoken once');
        c.dispose();
      },
    );
  });

  // 2 December. A recogniser error that came after the answer, inside the
  // answer's 700 ms, failed the call over the search it had just opened: the
  // full sheet came back with «ما سمعناك», or with «جوالك ما يقدر يسمعك» and
  // its Settings button, over the answer. speech_to_text 7.5.0 drops an error
  // only once it reports itself not listening after a stop(), and this call
  // stops nothing after a final word. The web stops hearing its engine once
  // it has answered.
  group('once it has answered, a late recogniser error changes nothing', () {
    for (final e in [
      'error_no_match',
      'error_speech_timeout',
      'error_client',
    ]) {
      test('$e after the final word', () async {
        final rec = FakeRecognizer();
        final c = controllerWith(
          rec,
          answerDelay: const Duration(milliseconds: 200),
        );
        await c.start();
        rec.say!('قهوة', true);
        await Future<void>.delayed(Duration.zero);
        expect(c.phase, CallPhase.answering);
        rec.fail!(e);
        await Future<void>.delayed(Duration.zero);
        expect(c.phase, CallPhase.answering, reason: 'not failed');
        expect(c.error, isNull);
        expect(went, hasLength(1));
        await Future<void>.delayed(const Duration(milliseconds: 250));
        expect(c.phase, CallPhase.idle, reason: 'the answer still ends it');
        expect(c.sheetOpen, isFalse);
        c.dispose();
      });
    }

    // The likelier way on a phone: the cap stops a recogniser that is still
    // listening and answers with the partial word, and an error arriving
    // while the plugin still reports itself listening goes through.
    test('after the cap answered with a partial word', () async {
      final rec = FakeRecognizer();
      final c = controllerWith(
        rec,
        maxListen: const Duration(milliseconds: 40),
        answerDelay: const Duration(milliseconds: 200),
      );
      await c.start();
      rec.say!('قهوة', false);
      await Future<void>.delayed(const Duration(milliseconds: 60));
      expect(rec.stopped, isTrue, reason: 'the cap has landed');
      expect(went, hasLength(1));
      rec.fail!('error_no_match');
      await Future<void>.delayed(Duration.zero);
      expect(c.phase, isNot(CallPhase.failed));
      await Future<void>.delayed(const Duration(milliseconds: 250));
      expect(c.phase, CallPhase.idle);
      c.dispose();
    });

    test('control: an error before the answer still fails the call', () async {
      final rec = FakeRecognizer();
      final c = controllerWith(rec);
      await c.start();
      rec.say!('قه', false);
      rec.fail!('error_no_match');
      await Future<void>.delayed(Duration.zero);
      expect(c.phase, CallPhase.failed);
      expect(c.error, CallCopy.noSpeech);
      c.dispose();
    });
  });

  test(
    'hanging up stops the recogniser and a late word changes nothing',
    () async {
      final rec = FakeRecognizer();
      final c = controllerWith(rec);
      await c.start();
      await c.hangUp();
      expect(rec.stopped, isTrue);
      rec.say!('قهوة', true);
      await Future<void>.delayed(const Duration(milliseconds: 30));
      expect(went, isEmpty);
      expect(c.phase, CallPhase.ended);
      c.dispose();
    },
  );
}
