/// When she starts speaking on /search (SearchScreen): a typed question is
/// waited on, one that is finished is not — the web's SearchClient.
library;

import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/data/voice_lines.dart';
import 'package:wain/screens/search_screen.dart';
import 'package:wain/voice/voice_service.dart';

import 'support.dart';

class _Said extends VoiceService {
  _Said()
    : super(
        player: _NoPlayer(),
        tts: _NoTts(),
        persona: () => PersonaId.shouq,
        ttsUrl: '',
      );
  final said = <String>[];

  @override
  Future<void> speak(List<SpeechPart> parts, {PersonaId? persona}) async =>
      said.add(parts.map((p) => p.text).join(' '));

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

Future<_Said> _search(WidgetTester t, {String q = ''}) async {
  t.view.physicalSize = const Size(390, 3200) * 2;
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
  final voice = _Said();
  final call = testController(sessions: []);
  addTearDown(call.dispose);
  await t.pumpWidget(
    MultiProvider(
      providers: [
        ChangeNotifierProvider<AppState>.value(
          value: AppState.ephemeral()..setVoiceEnabled(true),
        ),
        ChangeNotifierProvider<CallController>.value(value: call),
        ChangeNotifierProvider<VoiceService>.value(value: voice),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: SearchScreen(initialQuery: q)),
        ),
      ),
    ),
  );
  await t.pump();
  return voice;
}

void main() {
  final box = find.byKey(const ValueKey('search-input'));

  testWidgets('typed: she waits for the next word', (t) async {
    final voice = await _search(t);
    await t.enterText(box, 'قهوة');
    await t.pump(); // the frame the wait is counted from
    await t.pump(const Duration(milliseconds: 600));
    expect(voice.said, isEmpty);
    await t.pump(const Duration(milliseconds: 150));
    expect(voice.said, hasLength(1));
  });

  testWidgets('the keyboard\'s search key: she answers at once', (t) async {
    final voice = await _search(t);
    await t.enterText(box, 'قهوة');
    await t.testTextInput.receiveAction(TextInputAction.search);
    await t.pump();
    await t.pump(const Duration(milliseconds: 60));
    expect(voice.said, hasLength(1));
  });

  testWidgets('a question that arrives whole (the call\'s): at once', (
    t,
  ) async {
    final voice = await _search(t, q: 'قهوة');
    await t.pump(const Duration(milliseconds: 60));
    expect(voice.said, hasLength(1));
  });

  testWidgets('a hello and a thank-you are two answers, not one', (t) async {
    final voice = await _search(t);
    for (final q in ['هلا', 'شكراً']) {
      await t.enterText(box, q);
      await t.pump();
      await t.pump(const Duration(milliseconds: 800));
    }
    expect(voice.said, hasLength(2));
    expect(voice.said.toSet(), hasLength(2));
  });
}
