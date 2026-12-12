// ai/elevenlabs_session.dart without a LiveKit room. The job a caller brings
// from the agent before (agent_job.dart) is told as a contextual update, and
// elevenlabs_agents 0.6.1 throws on one sent before its client calls itself
// connected — which can be after the server's metadata, the controller's
// «connected». So the text waits for the status. And an update that fails to
// go out is reported as two errors, which the controller used to read as the
// call failing: a background note hung up a call that was otherwise fine.
import 'dart:async';

import 'package:elevenlabs_agents/elevenlabs_agents.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/ai/agent_health.dart';
import 'package:wain/ai/agent_job.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/ai/config.dart';
import 'package:wain/ai/elevenlabs_session.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/places.g.dart';

/// The SDK's client as far as the session sees it: a status, and a
/// `sendContextualUpdate` that throws unless connected, as 0.6.1's does.
class _Line implements AgentLine {
  _Line(this.callbacks, this.tools);
  final ConversationCallbacks callbacks;
  final Map<String, ClientTool> tools;

  @override
  ConversationStatus status = ConversationStatus.disconnected;
  final sent = <String>[];

  void setStatus(ConversationStatus s) {
    status = s;
    callbacks.onStatusChange?.call(status: s);
  }

  /// The server's conversation metadata: what the controller hears as
  /// «connected».
  void metadata() => callbacks.onConnect?.call(conversationId: 'conv_test');

  /// A send that failed on the data channel, reported the two ways 0.6.1
  /// reports it: the data stream's error and the update's own, in either
  /// order, a microtask apart.
  void failUpdate({required bool channelFirst}) {
    final e = Exception('publishData failed');
    void channel() => callbacks.onError?.call(
      'Data stream error',
      Exception('Failed to send message: $e'),
    );
    void update() =>
        callbacks.onError?.call('Failed to send contextual update', e);
    if (channelFirst) {
      channel();
      scheduleMicrotask(update);
    } else {
      update();
      scheduleMicrotask(channel);
    }
  }

  /// What `startSession` fails with, the way 0.6.1 fails: the error is
  /// reported as «Failed to start session» with the cause as its context,
  /// and then thrown (conversation_client.dart).
  Object? refuse;

  /// A start that does not return until this completes, as the SDK's does
  /// while it fetches the token and joins the room. [events] records what the
  /// line was asked to do, in order.
  Completer<void>? hold;
  final events = <String>[];

  @override
  Future<void> startSession({required String agentId}) async {
    setStatus(ConversationStatus.connecting);
    if (hold != null) await hold!.future;
    events.add('started');
    final e = refuse;
    if (e == null) return;
    setStatus(ConversationStatus.disconnected);
    callbacks.onError?.call('Failed to start session', e);
    throw e;
  }

  @override
  void sendContextualUpdate(String text) {
    if (status != ConversationStatus.connected) {
      throw StateError('Not connected to agent');
    }
    sent.add(text);
  }

  @override
  Future<void> endSession() async {
    events.add('end');
    setStatus(ConversationStatus.disconnected);
  }

  @override
  void dispose() => events.add('dispose');
}

/// Every timer due now has run.
Future<void> _turn() => Future<void>.delayed(Duration.zero);

void main() {
  late _Line line;
  late List<String> errors;

  Future<ElevenLabsSession> started({void Function()? onConnected}) async {
    final s = ElevenLabsSession(line: (c, t) => line = _Line(c, t));
    s.listen(
      onConnected: onConnected ?? () {},
      onSpeaking: (_) {},
      onDisconnected: ({dropped = false}) {},
      onError: errors.add,
    );
    await s.start(agentId: 'agent_test', tools: const {});
    return s;
  }

  setUp(() => errors = []);

  // review app-calls-1 (high): a hang-up while the token is still being
  // fetched used to end a session that did not exist yet, and the start then
  // went on to connect a room nothing could end. The session is ended once the
  // start has settled.
  test('ending while the agent is still being reached ends it once it is up', () async {
    final gate = Completer<void>();
    final s = ElevenLabsSession(
      line: (c, t) => line = _Line(c, t)..hold = gate,
    );
    s.listen(
      onConnected: () {},
      onSpeaking: (_) {},
      onDisconnected: ({dropped = false}) {},
      onError: errors.add,
    );
    final starting = s.start(agentId: 'agent_test', tools: const {});
    await _turn();
    await s.end();
    s.dispose();
    gate.complete();
    await starting;
    await _turn();
    expect(
      line.events,
      ['started', 'end', 'dispose'],
      reason: 'the room that came up is ended, and only then disposed',
    );
  });

  test('told before the client calls itself connected: held, and sent once '
      'when it does', () async {
    late ElevenLabsSession s;
    s = await started(onConnected: () => s.tell('سياق للتسليم'));
    line.metadata();
    expect(line.sent, isEmpty, reason: 'connecting: 0.6.1 would have thrown');
    line.setStatus(ConversationStatus.connected);
    expect(line.sent, ['سياق للتسليم']);
    line.callbacks.onStatusChange?.call(status: ConversationStatus.connected);
    expect(line.sent, hasLength(1), reason: 'told once');
    expect(errors, isEmpty);
    s.dispose();
  });

  test('told once connected: sent at once', () async {
    final s = await started();
    line.setStatus(ConversationStatus.connected);
    s.tell('سياق للتسليم');
    expect(line.sent, ['سياق للتسليم']);
    s.dispose();
  });

  test('a session put away before its line connected tells nobody', () async {
    final s = await started();
    s.tell('سياق للتسليم');
    s.dispose();
    line.setStatus(ConversationStatus.connected);
    expect(line.sent, isEmpty);
  });

  for (final channelFirst in [true, false]) {
    test('an update that did not go out is not an error of the call '
        '(${channelFirst ? 'the data channel' : 'the update'} reported '
        'first)', () async {
      final s = await started();
      line.setStatus(ConversationStatus.connected);
      s.tell('سياق للتسليم');
      line.failUpdate(channelFirst: channelFirst);
      await _turn();
      await _turn();
      expect(errors, isEmpty);
      s.dispose();
    });
  }

  test('any other error still reaches the controller — a data channel that '
      'failed some other send one turn late', () async {
    final s = await started();
    line.setStatus(ConversationStatus.connected);
    line.callbacks.onError?.call('Failed to start session', null);
    expect(errors, ['Failed to start session'], reason: 'at once');
    line.callbacks.onError?.call(
      'Data stream error',
      Exception('Failed to send message: gone'),
    );
    await _turn();
    expect(errors, ['Failed to start session', 'Data stream error']);
    s.dispose();
  });

  // 11 November. Every message 0.6.1 hands `onError` is a fixed English
  // string; what the server said is in the error's CONTEXT, which the session
  // dropped. So a start refused for credits — the token request answers with
  // the server's own words (token_service.dart) — reached the controller as
  // «Failed to start session»: the caller was told «ما قدرنا نوصلك», nothing
  // was remembered, and «اتصل مرة ثانية» rang the same agent again.
  group('a start refused for credits', () {
    setUp(AgentHealth.instance.reset);
    tearDown(AgentHealth.instance.reset);

    Exception refusal() => Exception(
      'Failed to fetch token (401): {"detail":{"status":"quota_exceeded",'
      '"message":"You\'ve run out of credits"}}',
    );

    test('the session hands the controller the server\'s words', () async {
      final s = ElevenLabsSession(
        line: (c, t) => line = _Line(c, t)..refuse = refusal(),
      );
      s.listen(
        onConnected: () {},
        onSpeaking: (_) {},
        onDisconnected: ({dropped = false}) {},
        onError: errors.add,
      );
      await expectLater(
        s.start(agentId: 'agent_test', tools: const {}),
        throwsException,
      );
      expect(errors, hasLength(1));
      expect(isQuotaRefusal(errors.single), isTrue);
      expect(errors.single, startsWith('Failed to start session'));
      s.dispose();
    });

    test(
      'a start that fails for anything else is reported as it was',
      () async {
        final s = ElevenLabsSession(
          line: (c, t) =>
              line = _Line(c, t)
                ..refuse = Exception('Failed to fetch token (500): oops'),
        );
        s.listen(
          onConnected: () {},
          onSpeaking: (_) {},
          onDisconnected: ({dropped = false}) {},
          onError: errors.add,
        );
        await expectLater(
          s.start(agentId: 'agent_test', tools: const {}),
          throwsException,
        );
        expect(errors, ['Failed to start session']);
        s.dispose();
      },
    );

    // 2 December. Her widget and his typed chat were refused at start with
    // this reason on the live site, the account off for both agents at once.
    // What 0.6.1's token request carries when it is refused this way was not
    // measured (the sentence was read off the web socket's close); the
    // session hands the controller whatever context comes with it, and the
    // controller must know the sentence there as it knows the credits words.
    test('the refusal of 2 December, in a start\'s context, is the account '
        'too', () async {
      final c = CallController(
        sessionFactory: ({required bool local}) => ElevenLabsSession(
          line: (cb, t) => line = _Line(cb, t)
            ..refuse = Exception(
              'Failed to fetch token (403): The AI agent you are trying to '
              'reach is not available.',
            ),
        ),
        places: kPlaces,
        indexOf: () => searchIndex,
        navigate: (_) {},
        shouqAgentId: 'agent_test',
      );
      await c.start();
      expect(c.phase, CallPhase.failed);
      expect(c.error, CallCopy.agentUnavailable);
      expect(AgentHealth.instance.available, isFalse);
      c.dispose();
    });

    test('the caller is told the agent is not available, and the redial is '
        'the free call', () async {
      final locals = <bool>[];
      final c = CallController(
        sessionFactory: ({required bool local}) {
          locals.add(local);
          return ElevenLabsSession(
            line: (cb, t) => line = _Line(cb, t)..refuse = refusal(),
          );
        },
        places: kPlaces,
        indexOf: () => searchIndex,
        navigate: (_) {},
        shouqAgentId: 'agent_test',
      );
      await c.start();
      expect(c.phase, CallPhase.failed);
      expect(
        c.error,
        CallCopy.agentUnavailable,
        reason: 'not «ما قدرنا نوصلك», which blames the line',
      );
      expect(AgentHealth.instance.available, isFalse);
      expect(c.isFree(CallPersona.shouq), isTrue);
      await c.start();
      expect(locals, [false, true], reason: 'our own search next');
      c.dispose();
    });
  });

  // C40, 2 December. A line that drops is a failed call — the web's rule
  // since 12 November — and in elevenlabs_agents 0.6.1 a drop is not an
  // error: the LiveKit room's own disconnect reaches `onDisconnect` with the
  // reason 'error', the agent leaving the room with 'agent', and our own
  // hang-up with 'user' (livekit_manager.dart, conversation_client.dart). The
  // session passed no reason on, so a dropped line read «انتهت المكالمة»,
  // the way calls end.
  group('a live line that closes', () {
    Future<CallController> live() async {
      final c = CallController(
        sessionFactory: ({required bool local}) =>
            ElevenLabsSession(line: (cb, t) => line = _Line(cb, t)),
        places: kPlaces,
        indexOf: () => searchIndex,
        navigate: (_) {},
        shouqAgentId: 'agent_test',
      );
      await c.start();
      line.setStatus(ConversationStatus.connected);
      line.metadata();
      expect(c.phase, CallPhase.live);
      return c;
    }

    test('by the room dropping is a failed call', () async {
      final c = await live();
      line.callbacks.onDisconnect?.call(DisconnectionDetails(reason: 'error'));
      expect(c.phase, CallPhase.failed);
      expect(c.error, CallCopy.callFailed);
      expect(c.sheetOpen, isTrue);
      c.dispose();
    });

    test('by the agent leaving is an ending', () async {
      final c = await live();
      line.callbacks.onDisconnect?.call(DisconnectionDetails(reason: 'agent'));
      expect(c.phase, CallPhase.ended);
      expect(c.error, isNull);
      c.dispose();
    });
  });

  // Through the controller, which ends a live agent call on any error it
  // hears: the job's note failing to go out must leave the call live.
  test('a live call stays live when the job it was told fails to go '
      'out', () async {
    addTearDown(AgentJobs.instance.reset);
    writeJob(JobAgent.shouqAnswer, asked: 'قهوة', shown: ['kuwait-towers']);
    final c = CallController(
      sessionFactory: ({required bool local}) =>
          ElevenLabsSession(line: (cb, t) => line = _Line(cb, t)),
      places: kPlaces,
      indexOf: () => searchIndex,
      navigate: (_) {},
      shouqAgentId: 'agent_test',
    );
    await c.start();
    line.setStatus(ConversationStatus.connected);
    line.metadata();
    expect(c.phase, CallPhase.live);
    expect(line.sent, hasLength(1), reason: 'the job was told');
    line.failUpdate(channelFirst: true);
    await _turn();
    await _turn();
    expect(c.phase, CallPhase.live);
    await c.hangUp();
    c.dispose();
  });
}
