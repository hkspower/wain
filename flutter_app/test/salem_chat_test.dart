// The typed-chat client against a real WebSocket server on localhost that
// speaks the ElevenLabs conversation protocol. No network beyond loopback.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:wain/ai/config.dart';
import 'package:wain/ai/salem_chat.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

class FakeAgent {
  late HttpServer server;
  final received = <Map<String, dynamic>>[];
  WebSocket? socket;
  String? path;
  String? protocol;
  final connected = Completer<void>();

  /// Set when the line closes from either end; [closeCode] is the code the
  /// closing end sent. A test that waits on this must say which end it means:
  /// a close the server made itself sets it too.
  bool closed = false;
  int? closeCode;

  Future<void> start() async {
    server = await HttpServer.bind('127.0.0.1', 0);
    server.listen((req) async {
      path = req.uri.toString();
      protocol = req.headers.value('sec-websocket-protocol');
      final ws = await WebSocketTransformer.upgrade(
        req,
        protocolSelector: (p) => p.first,
      );
      socket = ws;
      if (!connected.isCompleted) connected.complete();
      ws.listen(
        (data) {
          received.add(jsonDecode(data as String) as Map<String, dynamic>);
        },
        onDone: () {
          closed = true;
          closeCode = ws.closeCode;
        },
      );
    });
  }

  void say(Map<String, dynamic> m) => socket!.add(jsonEncode(m));
  Future<void> stop() async => server.close(force: true);
  ChannelFactory get factory =>
      (uri, protocols) => WebSocketChannel.connect(
        Uri.parse('ws://127.0.0.1:${server.port}${uri.path}?${uri.query}'),
        protocols: protocols,
      );
}

Future<void> until(bool Function() ok, [int ms = 2000]) async {
  final end = DateTime.now().add(Duration(milliseconds: ms));
  while (!ok()) {
    if (DateTime.now().isAfter(end)) fail('timed out waiting');
    await Future<void>.delayed(const Duration(milliseconds: 10));
  }
}

void main() {
  late FakeAgent agent;
  setUp(() async {
    agent = FakeAgent();
    await agent.start();
  });
  tearDown(() => agent.stop());

  test(
    'handshake: convai subprotocol, text_only, and no voice override',
    () async {
      final statuses = <ChatStatus>[];
      final h = startSalemChat(
        agentId: 'agent_x',
        connect: agent.factory,
        onStatus: statuses.add,
        onMessage: (_) {},
        onToolUnavailable: () {},
      );
      await agent.connected.future;
      await until(() => agent.received.isNotEmpty);
      final init = agent.received.first;
      expect(agent.protocol, 'convai');
      expect(agent.path, contains('agent_id=agent_x'));
      // A source outside the server's enum (`conversation_initiation_source`)
      // — «wain-salem-chat» until 1 October — and no typed conversation was
      // ever recorded. The Flutter SDK sends «flutter_sdk».
      expect(agent.path, contains('source=flutter_sdk'));
      expect(init['source_info'], {'source': 'flutter_sdk', 'version': '1'});
      expect(init['type'], 'conversation_initiation_client_data');
      expect(init['conversation_config_override'], {
        'conversation': {'text_only': true},
      }, reason: "no voice override: the agent's own voice (14 October)");
      expect(statuses, [
        ChatStatus.connecting,
      ], reason: 'not "connected" until the agent says so');

      agent.say({'type': 'conversation_initiation_metadata'});
      await until(() => statuses.contains(ChatStatus.connected));
      h.close();
    },
  );

  test('agent responses arrive; user messages go out; ping is answered with its event id', () async {
    final messages = <ChatMessage>[];
    final statuses = <ChatStatus>[];
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: messages.add,
      onToolUnavailable: () {},
    );
    await agent.connected.future;
    agent.say({'type': 'conversation_initiation_metadata'});
    agent.say({
      'type': 'agent_response',
      'agent_response_event': {'agent_response': 'هلا!'},
    });
    await until(() => messages.isNotEmpty);
    expect(messages.single.role, 'agent');
    expect(messages.single.text, 'هلا!');

    h.send('قهوة');
    await until(() => agent.received.any((m) => m['type'] == 'user_message'));
    expect(
      agent.received.firstWhere((m) => m['type'] == 'user_message')['text'],
      'قهوة',
    );

    agent.say({
      'type': 'ping',
      'ping_event': {'event_id': 7},
    });
    await until(() => agent.received.any((m) => m['type'] == 'pong'));
    expect(
      agent.received.firstWhere((m) => m['type'] == 'pong')['event_id'],
      7,
    );
    h.close();
  });

  test('cleanReply: voice directions and the phone filler are not text', () {
    expect(cleanReply('[sad] ما عندي مطعم ياباني.'), 'ما عندي مطعم ياباني.');
    expect(
      cleanReply('أقرب شي [happy] مارينا كريسنت.'),
      'أقرب شي مارينا كريسنت.',
    );
    expect(cleanReply('ثانية وحدة…. [happy] يا هلا!'), 'يا هلا!');
    expect(cleanReply('[laughs softly] أكيد'), 'أكيد');
    expect(cleanReply('ثانية وحدة…'), '');
    expect(cleanReply('[مؤقت] سوق شرق'), '[مؤقت] سوق شرق');
    expect(cleanReply('استنى ثانية وحدة بس'), 'استنى ثانية وحدة بس');
  });

  test('on the wire: a tagged reply arrives clean, and a filler alone draws nothing', () async {
    final messages = <ChatMessage>[];
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: (_) {},
      onMessage: messages.add,
      onToolUnavailable: () {},
    );
    await agent.connected.future;
    agent.say({'type': 'conversation_initiation_metadata'});
    agent.say({
      'type': 'agent_response',
      'agent_response_event': {'agent_response': 'ثانية وحدة…'},
    });
    agent.say({
      'type': 'agent_response',
      'agent_response_event': {'agent_response': '[warm] أبشر، شاطئ المارينا.'},
    });
    await until(() => messages.isNotEmpty);
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(messages.map((m) => m.text), ['أبشر، شاطئ المارينا.']);
    h.close();
  });

  test('a registered tool is run and its result returned; a failing one answers is_error', () async {
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: (_) {},
      onMessage: (_) {},
      onToolUnavailable: () {},
      clientTools: {
        'show_places': (p) => 'found ${p['query']}',
        'boom': (p) => throw StateError('nope'),
      },
    );
    await agent.connected.future;
    agent.say({
      'type': 'client_tool_call',
      'client_tool_call': {
        'tool_call_id': 'c1',
        'tool_name': 'show_places',
        'parameters': {'query': 'بحر'},
      },
    });
    agent.say({
      'type': 'client_tool_call',
      'client_tool_call': {
        'tool_call_id': 'c2',
        'tool_name': 'boom',
        'parameters': {},
      },
    });
    await until(
      () =>
          agent.received
              .where((m) => m['type'] == 'client_tool_result')
              .length ==
          2,
    );
    final results = {
      for (final m in agent.received.where(
        (m) => m['type'] == 'client_tool_result',
      ))
        m['tool_call_id']: m,
    };
    expect(results['c1']!['result'], 'found بحر');
    expect(results['c1']!['is_error'], false);
    expect(results['c2']!['is_error'], true);
    expect(results['c2']!['result'], contains('nope'));
    h.close();
  });

  test(
    'an unregistered tool is answered with an error rather than left to hang',
    () async {
      var unavailable = 0;
      final h = startSalemChat(
        agentId: 'a',
        connect: agent.factory,
        onStatus: (_) {},
        onMessage: (_) {},
        onToolUnavailable: () => unavailable++,
      );
      await agent.connected.future;
      agent.say({
        'type': 'client_tool_call',
        'client_tool_call': {
          'tool_call_id': 'z',
          'tool_name': 'mystery',
          'parameters': {},
        },
      });
      await until(
        () => agent.received.any((m) => m['type'] == 'client_tool_result'),
      );
      final r = agent.received.firstWhere(
        (m) => m['type'] == 'client_tool_result',
      );
      expect(r['tool_call_id'], 'z');
      expect(r['is_error'], true);
      expect(r['result'], 'not available in text chat');
      expect(unavailable, 1);
      h.close();
    },
  );

  test(
    'a normal close (1000) is "disconnected"; anything else is an error',
    () async {
      final statuses = <ChatStatus>[];
      startSalemChat(
        agentId: 'a',
        connect: agent.factory,
        onStatus: statuses.add,
        onMessage: (_) {},
        onToolUnavailable: () {},
      );
      await agent.connected.future;
      await agent.socket!.close(1000);
      await until(() => statuses.contains(ChatStatus.disconnected));

      final a2 = FakeAgent();
      await a2.start();
      final s2 = <ChatStatus>[];
      startSalemChat(
        agentId: 'a',
        connect: a2.factory,
        onStatus: s2.add,
        onMessage: (_) {},
        onToolUnavailable: () {},
      );
      await a2.connected.future;
      await a2.socket!.close(1011, 'server error');
      await until(() => s2.contains(ChatStatus.error));
      await a2.stop();
    },
  );

  // 2 October: every conversation that afternoon ended at 0 s, «[quota_
  // exceeded] You've run out of credits», and the page offered an instant
  // retry. The reason arrives as the close reason.
  test(
    'a close for credits says unavailable; any other refusal does not',
    () async {
      var unavailable = 0;
      final statuses = <ChatStatus>[];
      startSalemChat(
        agentId: 'a',
        connect: agent.factory,
        onStatus: statuses.add,
        onMessage: (_) {},
        onToolUnavailable: () {},
        onUnavailable: () => unavailable++,
      );
      await agent.connected.future;
      await agent.socket!.close(
        1008,
        "[quota_exceeded] You've run out of credits. Add credits or upgrade your plan.",
      );
      await until(() => statuses.contains(ChatStatus.error));
      expect(unavailable, 1);

      final a2 = FakeAgent();
      await a2.start();
      var other = 0;
      final s2 = <ChatStatus>[];
      startSalemChat(
        agentId: 'a',
        connect: a2.factory,
        onStatus: s2.add,
        onMessage: (_) {},
        onToolUnavailable: () {},
        onUnavailable: () => other++,
      );
      await a2.connected.future;
      await a2.socket!.close(1008, 'policy violation');
      await until(() => s2.contains(ChatStatus.error));
      expect(other, 0);
      await a2.stop();
    },
  );

  // 2 December, about 11:22 UTC: his typed chat on the live site was refused
  // at start with code 3000 and this reason, and so was her widget. Both
  // agents at once, so it is the account; the chat read it as a plain refusal
  // and offered its retry at once.
  test('the refusal of 2 December, as a close at the door, says unavailable; '
      'so does it as an error message', () async {
    const reason = 'The AI agent you are trying to reach is not available.';
    var unavailable = 0;
    final statuses = <ChatStatus>[];
    startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
      onUnavailable: () => unavailable++,
    );
    await agent.connected.future;
    await agent.socket!.close(3000, reason);
    await until(() => statuses.contains(ChatStatus.error));
    expect(unavailable, 1);

    final a2 = FakeAgent();
    await a2.start();
    var said = 0;
    final s2 = <ChatStatus>[];
    startSalemChat(
      agentId: 'a',
      connect: a2.factory,
      onStatus: s2.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
      onUnavailable: () => said++,
    );
    await a2.connected.future;
    a2.say({'type': 'error', 'code': 3000, 'message': reason});
    await until(() => s2.contains(ChatStatus.error));
    expect(said, 1);
    await a2.stop();
  });

  test('the copy says so without naming the provider', () {
    expect(ChatCopy.unavailable, contains('مو متاح الحين'));
    expect(ChatCopy.unavailable, isNot(contains('جرّب مرة ثانية')));
    expect(AiPrivacyCopy.chatNotice, isNot(contains('ElevenLabs')));
    expect(AiPrivacyCopy.consentBody, isNot(contains('ElevenLabs')));
  });

  test('never hears back: error after the connect timeout, and the socket is closed', () async {
    final statuses = <ChatStatus>[];
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
      connectTimeout: const Duration(milliseconds: 80),
    );
    await agent.connected.future;
    await until(() => statuses.contains(ChatStatus.error));
    // The timer closed the line, and the server saw it: not left open for it to
    // hold. (Red with the close removed from the timer, green as written.) The
    // timer sends no close code, so the server reads 1005, not a chosen one.
    await until(() => agent.closed);
    h.close();
  });

  // review app-calls-4: a greeting that arrives after the connect timer has
  // already closed the line must not flip the chat back to «connected», or the
  // composer opens on a socket that is gone.
  test('metadata that arrives after the timer has given up does not reconnect', () async {
    final statuses = <ChatStatus>[];
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
      connectTimeout: const Duration(milliseconds: 80),
    );
    await agent.connected.future;
    await until(() => statuses.contains(ChatStatus.error));
    agent.say({'type': 'conversation_initiation_metadata'});
    await Future<void>.delayed(const Duration(milliseconds: 40));
    expect(statuses.last, ChatStatus.error, reason: 'the line stays closed');
    expect(statuses.contains(ChatStatus.connected), isFalse);
    h.close();
  });

  // 15 October: the site ends the session on a refusal for credits sent as a
  // message, because the SDK treats an `error` event as non-fatal and the
  // server may keep the socket open — then the page waited for the connect
  // timer or for a reply that never came. The app did the same.
  const quotaMessage = {
    'type': 'error',
    'message': "[quota_exceeded] You've run out of credits. Add credits or upgrade your plan.",
  };

  test('a refusal for credits before the greeting: the line ends at once, '
      'said as unavailable, and the socket is closed', () async {
    final statuses = <ChatStatus>[];
    var unavailable = 0;
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
      onUnavailable: () => unavailable++,
      connectTimeout: const Duration(seconds: 5),
    );
    await agent.connected.future;
    final at = DateTime.now();
    agent.say(quotaMessage);
    await until(() => statuses.contains(ChatStatus.error));
    expect(
      DateTime.now().difference(at),
      lessThan(const Duration(seconds: 2)),
      reason: 'at once, not at the connect timer',
    );
    expect(unavailable, 1);
    await until(() => agent.closed);
    expect(agent.closeCode, 1000, reason: 'closed on purpose, as unavailable');
    h.close();
  });

  test('a refusal for credits mid-chat: the line ends, and a message typed '
      'after it is not sent', () async {
    final statuses = <ChatStatus>[];
    var unavailable = 0;
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
      onUnavailable: () => unavailable++,
      connectTimeout: const Duration(seconds: 5),
    );
    await agent.connected.future;
    agent.say({'type': 'conversation_initiation_metadata'});
    await until(() => statuses.contains(ChatStatus.connected));
    agent.say(quotaMessage);
    await until(() => statuses.contains(ChatStatus.error));
    expect(unavailable, 1);
    await until(() => agent.closed);
    h.send('قهوة');
    await Future<void>.delayed(const Duration(milliseconds: 100));
    expect(
      agent.received.where((m) => m['type'] == 'user_message'),
      isEmpty,
      reason: 'nothing goes out on a line that has ended',
    );
    expect(unavailable, 1, reason: 'reported once');
    h.close();
  });

  test('agent switched off ("none"): error at once, nothing opened', () {
    final statuses = <ChatStatus>[];
    final h = startSalemChat(
      agentId: '',
      connect: (_, _) => throw StateError('must not connect'),
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
    );
    expect(statuses, [ChatStatus.error]);
    h.send('x');
    h.close();
  });

  // 14 October: no Salem agent is the free chat, which the screen answers from
  // its own search. The chat itself never opens a socket for a missing id, and
  // it has no path to her agent: its only id is his, or nothing.
  test('no Salem agent: no socket opens, and the chat says so', () {
    var opened = 0;
    final statuses = <ChatStatus>[];
    final h = startSalemChat(
      connect: (_, _) {
        opened++;
        throw StateError('must not connect');
      },
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
    );
    expect(opened, 0, reason: 'a null id is no socket');
    expect(statuses, [ChatStatus.error]);
    h.send('x');
    h.close();
  });

  // The job a visitor brings from another agent (agent_job.dart) goes in as a
  // contextual update: background the agent reads, never a message it
  // answers — the web's `tell`.
  test('tell: a contextual_update on the open line, and nothing once it is '
      'closed or with nothing to say', () async {
    final statuses = <ChatStatus>[];
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
    );
    await agent.connected.future;
    agent.say({'type': 'conversation_initiation_metadata'});
    await until(() => statuses.contains(ChatStatus.connected));
    expect(h.tell('سياق للتسليم: الزائر جاي من مكالمته مع شوق.'), isTrue);
    await until(
      () => agent.received.any((m) => m['type'] == 'contextual_update'),
    );
    expect(
      agent.received.where((m) => m['type'] == 'contextual_update').single,
      {
        'type': 'contextual_update',
        'text': 'سياق للتسليم: الزائر جاي من مكالمته مع شوق.',
      },
    );
    expect(h.tell('   '), isFalse, reason: 'nothing to say is not said');
    h.close();
    expect(h.tell('x'), isFalse, reason: 'a closed line takes nothing');
    expect(
      agent.received.where((m) => m['type'] == 'contextual_update'),
      hasLength(1),
    );
  });

  // The web's `tell` asks the socket whether it is OPEN. The app's asked only
  // whether the visitor had closed it, so after the SERVER closed the line it
  // said «sent» of a write the closed sink had swallowed.
  test('tell: nothing once the server has closed the line', () async {
    final statuses = <ChatStatus>[];
    final h = startSalemChat(
      agentId: 'a',
      connect: agent.factory,
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
    );
    await agent.connected.future;
    agent.say({'type': 'conversation_initiation_metadata'});
    await until(() => statuses.contains(ChatStatus.connected));
    await agent.socket!.close(1000);
    await until(() => statuses.contains(ChatStatus.disconnected));
    expect(h.tell('سياق للتسليم'), isFalse, reason: 'nobody on the line');
    h.close();
  });

  test('a refused connection is an error, not a hang', () async {
    final statuses = <ChatStatus>[];
    final dead = await HttpServer.bind('127.0.0.1', 0);
    final port = dead.port;
    await dead.close(force: true);
    startSalemChat(
      agentId: 'a',
      connect: (uri, p) => WebSocketChannel.connect(
        Uri.parse('ws://127.0.0.1:$port/x'),
        protocols: p,
      ),
      onStatus: statuses.add,
      onMessage: (_) {},
      onToolUnavailable: () {},
    );
    await until(() => statuses.contains(ChatStatus.error));
  });
}
