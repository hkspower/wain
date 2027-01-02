import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/social_act.dart';
import 'package:wain/data/told.dart';
import 'package:wain/data/voice_clips.g.dart';
import 'package:wain/data/voice_lines.dart';
import 'package:wain/voice/voice_service.dart';

class FakePlayer implements ClipPlayer {
  final clips = <List<Clip>>[];
  final bytes = <Uint8List>[];
  bool ok = true;

  /// The recording that will not play, when one should not.
  int? breaksAt;
  int stops = 0;
  @override
  Future<int> playClips(List<Clip> c) async {
    clips.add(c);
    return breaksAt ?? c.length;
  }

  @override
  Future<bool> playBytes(Uint8List b) async {
    bytes.add(b);
    return ok;
  }

  @override
  Future<void> stop() async => stops++;
}

class FakeTts implements TtsBackend {
  final spoken = <List<String>>[];
  @override
  Future<void> speakLines(List<String> lines) async => spoken.add(lines);
  @override
  Future<void> stop() async {}
}

const part = SpeechPart(
  key: 'try-kuwait-towers',
  text: 'جرّب أبراج الكويت بمدينة الكويت. ١٨٧ متر — فوق الخليج',
);
final audio = Uint8List.fromList(List.filled(600, 7));

VoiceService make(
  http.Client client,
  FakePlayer p,
  FakeTts t, {
  PersonaId persona = PersonaId.shouq,
  String url = 'https://x.test/api/tts.php',
  Map<String, (String, double)> recordings = const {},
}) => VoiceService(
  player: p,
  tts: t,
  persona: () => persona,
  client: client,
  ttsUrl: url,
  recordings: recordings,
);

/// A client nothing may ask: her recordings are in the app.
http.Client get noNetwork =>
    MockClient((r) async => fail('asked the network for ${r.url}'));

void main() {
  test(
    'tier 1: her recordings, from the app itself, with their volume',
    () async {
      final player = FakePlayer(), tts = FakeTts();
      final v = make(
        noNetwork,
        player,
        tts,
        recordings: {
          'shouq/try-kuwait-towers': ('voice/shouq/try-kuwait-towers.mp3', 0.6),
        },
      );
      await v.speak([part]);
      final clip = player.clips.single.single;
      expect(clip.asset, 'voice/shouq/try-kuwait-towers.mp3');
      expect(clip.volume, 0.6);
      expect(tts.spoken, isEmpty);
    },
  );

  test('a missing recording for ANY part means none at all — no half-recorded sentence', () async {
    final player = FakePlayer(), tts = FakeTts();
    final posted = <String>[];
    final v = make(
      MockClient((r) async {
        posted.add(r.url.path);
        return http.Response('', 503);
      }),
      player,
      tts,
      recordings: {'shouq/try-kuwait-towers': ('a.mp3', 1)},
    );
    await v.speak([
      part,
      const SpeechPart(key: 'best-kuwait-towers', text: 'روح وقت الغروب.'),
    ]);
    expect(player.clips, isEmpty);
    // One request per sentence since 3 October.
    expect(posted, [
      '/api/tts.php',
      '/api/tts.php',
    ], reason: 'fell through to the bridge');
  });

  test('a sentence with the visitor\'s own word is said by its stand-in, and the words stay on screen', () async {
    final player = FakePlayer(), tts = FakeTts();
    final v = make(
      noNetwork,
      player,
      tts,
      recordings: {
        'shouq/any-missed': ('missed.mp3', 1),
        'shouq/try-kuwait-towers': ('try.mp3', 1),
      },
    );
    await v.speak([
      SpeechPart(text: missedLine(['ياباني']), note: true, clip: 'any-missed'),
      part,
    ]);
    expect(player.clips.single.map((c) => c.asset), ['missed.mp3', 'try.mp3']);
    expect(player.clips.single.first.text, contains('«ياباني»'));
    expect(tts.spoken, isEmpty);
  });

  test('a recording that will not play: the phone\'s voice says that sentence and the rest, once', () async {
    final player = FakePlayer()..breaksAt = 1, tts = FakeTts();
    final v = make(
      noNetwork,
      player,
      tts,
      recordings: {
        'shouq/try-kuwait-towers': ('try.mp3', 1),
        'shouq/best-kuwait-towers': ('best.mp3', 1),
      },
    );
    await v.speak([
      part,
      const SpeechPart(key: 'best-kuwait-towers', text: 'روح وقت الغروب.'),
    ]);
    expect(tts.spoken, [
      ['روح وقت الغروب.'],
    ], reason: 'not the sentence she has already said');
    expect(v.speaking, isFalse);
  });

  test('optional parts are skipped on the recorded path', () {
    final v = make(
      noNetwork,
      FakePlayer(),
      FakeTts(),
      recordings: {'shouq/try-kuwait-towers': ('a.mp3', 1)},
    );
    expect(
      v.resolveClips([const SpeechPart(text: 'قهوة؟', optional: true), part]),
      hasLength(1),
    );
  });

  test('the persona picks the recordings', () {
    final v = make(
      noNetwork,
      FakePlayer(),
      FakeTts(),
      persona: PersonaId.salem,
      recordings: {
        'shouq/try-kuwait-towers': ('a.mp3', 1),
        'salem/try-kuwait-towers': ('b.mp3', 1),
      },
    );
    expect(v.resolveClips([part])!.single.asset, 'b.mp3');
  });

  test('a sentence\'s own recording comes before the one that stands in', () {
    final v = make(
      noNetwork,
      FakePlayer(),
      FakeTts(),
      recordings: {
        'shouq/hours-jacc': ('own.mp3', 1),
        'shouq/any-hours': ('any.mp3', 1),
      },
    );
    String? plays(String key) => v
        .resolveClips([SpeechPart(key: key, text: '…', clip: 'any-hours')])
        ?.single
        .asset;
    expect(plays('hours-jacc'), 'own.mp3');
    expect(plays('hours-new-place'), 'any.mp3');
  });

  test('one that is only worth reading does not take her voice away', () {
    final v = make(
      noNetwork,
      FakePlayer(),
      FakeTts(),
      recordings: {'shouq/try-kuwait-towers': ('a.mp3', 1)},
    );
    const best = SpeechPart(key: 'best-kuwait-towers', text: 'روح العصر.');
    const spare = SpeechPart(
      key: 'best-kuwait-towers',
      text: 'روح العصر.',
      spare: true,
    );
    expect(v.resolveClips([part, spare]), hasLength(1));
    expect(v.resolveClips([part, best]), isNull);
    expect(v.resolveClips([spare]), isNull, reason: 'nothing of hers to say');
  });

  test('every answer she gives is in her own voice, from the app\'s files', () {
    final v = make(noNetwork, FakePlayer(), FakeTts(), recordings: kVoiceClips);
    final silent = <String>{};
    void said(String what, List<SpeechPart> parts) {
      if (parts.isNotEmpty && v.resolveClips(parts) == null) {
        silent.add('$what: ${parts.map((p) => p.text).join(' ')}');
      }
    }

    for (final p in kPlaces) {
      for (var month = 0; month < 12; month++) {
        for (final hour in const [8, 14, 20]) {
          said(p.slug, placeParts(p, month, hour));
        }
      }
      for (final what in const [
        'hours',
        'entry',
        'phone',
        'instagram',
        'website',
        'booking',
        'parking',
      ]) {
        said('${p.slug} $what', factParts(p, what));
      }
    }
    for (final act in SocialAct.values) {
      said(act.name, socialParts(act));
    }
    final asked =
        (jsonDecode(File('test/fixtures/told_parity.json').readAsStringSync())
                as Map)['asked']
            as List;
    for (final a in asked.cast<Map<String, dynamic>>()) {
      for (final on in (a['on'] as List).whereType<Map<String, dynamic>>()) {
        said(a['q'] as String, [
          for (final x in on['parts'] as List)
            SpeechPart(
              text: x[0] as String,
              key: x[3] as String?,
              clip: x[4] as String?,
              spare: x[5] as bool,
            ),
        ]);
      }
    }
    expect(silent, isEmpty);

    // The list is written by a script; the files are what pubspec.yaml ships.
    for (final (file, _) in kVoiceClips.values) {
      expect(File('assets/$file').existsSync(), isTrue, reason: file);
    }
    expect(
      File('pubspec.yaml').readAsStringSync(),
      contains('- assets/voice/shouq/'),
    );
  });

  test('tier 2: the bridge gets {persona, text} with the speech-prepared sentence, and its audio plays', () async {
    final player = FakePlayer(), tts = FakeTts();
    late Map<String, dynamic> body;
    final v = make(
      MockClient((r) async {
        body = jsonDecode(r.body) as Map<String, dynamic>;
        return http.Response.bytes(
          audio,
          200,
          headers: {'content-type': 'audio/mpeg'},
        );
      }),
      player,
      tts,
    );
    await v.speak([part]);
    expect(body['persona'], 'shouq');
    expect(
      body['text'],
      'جرّب أبراج الكويت بمدينة الكويت. 187 متر، فوق الخليج',
      reason: 'Western digits and a comma for the dash: what a voice can read',
    );
    expect(player.bytes.single, audio);
    expect(tts.spoken, isEmpty);
  });

  test('an answer goes a sentence per request, without the echo; one failure sends all of it to the device voice', () async {
    final player = FakePlayer(), tts = FakeTts();
    final texts = <String>[];
    var failSecond = false;
    final v = make(
      MockClient((r) async {
        final text =
            (jsonDecode(r.body) as Map<String, dynamic>)['text'] as String;
        texts.add(text);
        if (failSecond && text.contains('ثاني'))
          return http.Response('nope', 500);
        return http.Response.bytes(
          audio,
          200,
          headers: {'content-type': 'audio/mpeg'},
        );
      }),
      player,
      tts,
    );
    const answer = [
      SpeechPart(text: 'قهوة هادية؟', optional: true),
      SpeechPart(text: 'جملة أولى.'),
      SpeechPart(text: 'جملة ثانية.'),
      SpeechPart(text: 'جملة ثالثة.'),
    ];
    await v.speak(answer);
    expect(texts, hasLength(3), reason: 'one request per sentence');
    expect(
      texts.any((t) => t.contains('قهوة')),
      isFalse,
      reason: 'the echo of the question is never sent',
    );
    expect(player.bytes, hasLength(3));
    expect(tts.spoken, isEmpty);

    texts.clear();
    player.bytes.clear();
    failSecond = true;
    await v.speak(answer);
    expect(player.bytes, isEmpty, reason: 'never half in her voice');
    expect(
      tts.spoken.single,
      hasLength(4),
      reason: 'the device voice reads the whole answer, echo included',
    );
  });

  for (final status in [404, 503, 403]) {
    test(
      'bridge answering $status is remembered: asked once, then straight to the device voice',
      () async {
        final player = FakePlayer(), tts = FakeTts();
        var asks = 0;
        final v = make(
          MockClient((r) async {
            asks++;
            return http.Response('', status);
          }),
          player,
          tts,
        );
        await v.speak([part]);
        await v.speak([part]);
        expect(asks, 1);
        expect(v.bridgeOff, isTrue);
        expect(tts.spoken, hasLength(2));
      },
    );
  }

  for (final status in [500, 429, 502]) {
    test(
      'bridge answering $status is NOT remembered — a second try can win',
      () async {
        var asks = 0;
        final v = make(
          MockClient((r) async {
            asks++;
            return http.Response('', status);
          }),
          FakePlayer(),
          FakeTts(),
        );
        await v.speak([part]);
        await v.speak([part]);
        expect(asks, 2);
        expect(v.bridgeOff, isFalse);
      },
    );
  }

  test(
    'an error page wearing a 200 (under 512 bytes, or not audio) is rejected',
    () async {
      for (final reply in [
        http.Response.bytes(
          Uint8List(100),
          200,
          headers: {'content-type': 'audio/mpeg'},
        ),
        http.Response.bytes(audio, 200, headers: {'content-type': 'text/html'}),
      ]) {
        final player = FakePlayer(), tts = FakeTts();
        final v = make(MockClient((r) async => reply), player, tts);
        await v.speak([part]);
        expect(player.bytes, isEmpty);
        expect(tts.spoken, hasLength(1));
      }
    },
  );

  test('a slow bridge gives up on the listener after the deadline and the device voice speaks', () async {
    final player = FakePlayer(), tts = FakeTts();
    final v = VoiceService(
      player: player,
      tts: tts,
      persona: () => PersonaId.shouq,
      ttsUrl: 'https://x.test/api/tts.php',
      recordings: const {},
      client: MockClient((r) async {
        await Future<void>.delayed(
          kTtsDeadline + const Duration(milliseconds: 300),
        );
        return http.Response.bytes(
          audio,
          200,
          headers: {'content-type': 'audio/mpeg'},
        );
      }),
    );
    await v.speak([part]);
    expect(player.bytes, isEmpty);
    expect(tts.spoken, hasLength(1));
    expect(v.bridgeOff, isFalse, reason: 'a timeout is not remembered');
  }, timeout: const Timeout(Duration(seconds: 15)));

  test('hours are written «٨ ص» and said «٨ الصبح», by the bridge and by the phone', () async {
    const hours = SpeechPart(
      text: 'يفتح ٨ ص – ١١ م.',
      say: 'يفتح من ٨ الصبح لين ١١ بالليل.',
    );
    final asked = <String>[];
    final bridge = MockClient((r) async {
      asked.add((jsonDecode(r.body) as Map)['text'] as String);
      return http.Response('', 500);
    });
    final tts = FakeTts();
    await make(bridge, FakePlayer(), tts).speak(const [hours]);
    expect(asked.single, contains('الصبح'));
    expect(tts.spoken.single.single, contains('الصبح'));
    expect(tts.spoken.single.single, isNot(contains('ص –')));
  });

  test('bridge switched off ("none"): no request, device voice', () async {
    final tts = FakeTts();
    var asks = 0;
    final v = make(
      MockClient((r) async {
        asks++;
        return http.Response('{}', 200);
      }),
      FakePlayer(),
      tts,
      url: '',
    );
    await v.speak([part]);
    expect(asks, 0);
    expect(tts.spoken, hasLength(1));
  });

  test('a newer sentence silences the last: a slow first one never speaks over the second', () async {
    final tts = FakeTts();
    final v = make(
      MockClient((r) async {
        return http.Response('', 503);
      }),
      FakePlayer(),
      tts,
    );
    final first = v.speak([const SpeechPart(text: 'واحد')]);
    final second = v.speak([const SpeechPart(text: 'اثنين')]);
    await Future.wait([first, second]);
    expect(tts.spoken.expand((l) => l).toList(), ['اثنين']);
  });

  test(
    'speaking is reported while audio plays, and stop() clears it',
    () async {
      final v = make(
        MockClient((r) async => http.Response('', 503)),
        FakePlayer(),
        FakeTts(),
      );
      final seen = <bool>[];
      v.addListener(() => seen.add(v.speaking));
      await v.speak([const SpeechPart(text: 'x')]);
      expect(seen, containsAllInOrder([true, false]));
      await v.stop();
      expect(v.speaking, isFalse);
    },
  );

  test(
    'a per-utterance persona: سالم\'s chat speaks in his voice, and the '
    'next sentence is back to the chosen one (voice.ts, 3 October)',
    () async {
      final player = FakePlayer(), tts = FakeTts();
      final personas = <String>[];
      final v = make(
        MockClient((r) async {
          personas.add(
            (jsonDecode(r.body) as Map<String, dynamic>)['persona'] as String,
          );
          return http.Response.bytes(
            audio,
            200,
            headers: {'content-type': 'audio/mpeg'},
          );
        }),
        player,
        tts,
        recordings: {'salem/try-kuwait-towers': ('salem.mp3', 1)},
      );
      // The recordings are his, though the preference says شوق.
      await v.speak([part], persona: PersonaId.salem);
      expect(player.clips.single.single.asset, 'salem.mp3');
      // A sentence with no clip goes to the bridge — in his voice too.
      const free = SpeechPart(text: 'هذي كل الأماكن اللي عندي.');
      await v.speak([free], persona: PersonaId.salem);
      // And without the override, the preference again.
      await v.speak([free]);
      expect(personas, ['salem', 'shouq']);
    },
  );

  test('resolveTtsUrl: off by default (the bridge is closed), a URL turns it on', () {
    // Closed on 15 October and its endpoint moved off the server: a build that
    // names no bridge must not ask one that is gone.
    expect(resolveTtsUrl(''), '');
    expect(resolveTtsUrl('none'), '');
    expect(resolveTtsUrl('https://s.example/tts'), 'https://s.example/tts');
  });
}
