/// صوت وين — the spoken answer, in three tiers, each a fallback for the last:
///
///  1. her recordings, which are in the app (`npm run flutter:voice`). They were
///     streamed from wainkw.com until 23 December: a site deploy, the network
///     and a round trip per sentence stood between the question and her voice;
///  2. a live render from wain's bridge (`/api/tts.php`), for sentences no clip
///     covers — 4 seconds' patience, then give up on the LISTENER (the render
///     itself carries on server-side, so the characters are paid for once);
///  3. the platform's own Arabic voice.
///
/// Mirrors `voice.ts`. Two rules carry over exactly: a bridge that answers
/// 404, 503 or 403 cannot change while the app is open, so it is remembered
/// and never asked again this run; and a timeout, a 5xx or a 429 are NOT
/// remembered, because a second try can win.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../data/voice_clips.g.dart';
import '../data/voice_lines.dart';

const String _ttsConfigured = String.fromEnvironment('WAIN_TTS_URL');
const Duration kTtsDeadline = Duration(seconds: 4);

/// Off unless a build names it: the owner closed the bridge on 15 October and
/// `/api/tts.php` was moved off the server, as on the web (voice.ts), so every
/// answer is read by the phone's own voice. A URL turns it back on — absolute,
/// because a native app has no origin to be relative to — once the endpoint
/// is reinstalled. `none` stays off.
String resolveTtsUrl([String configured = _ttsConfigured]) {
  final c = configured.trim();
  return c.isEmpty || c.toLowerCase() == 'none' ? '' : c;
}

/// The breath between two sentences, as on the web (`SENTENCE_GAP_MS`).
const Duration kSentenceGap = Duration(milliseconds: 320);

/// One recorded sentence: its file under `assets/`, how loud to play it, and
/// its words, for the phone's voice if the file will not play.
class Clip {
  final String asset;
  final double volume;
  final String text;
  const Clip(this.asset, this.volume, this.text);
}

abstract class ClipPlayer {
  /// Plays in order. How many played to the end before one would not.
  Future<int> playClips(List<Clip> clips);
  Future<bool> playBytes(Uint8List mp3);
  Future<void> stop();
}

abstract class TtsBackend {
  /// Speaks each line in turn; completes when the last has finished.
  Future<void> speakLines(List<String> lines);
  Future<void> stop();
}

class VoiceService extends ChangeNotifier {
  VoiceService({
    required this.player,
    required this.tts,
    required this.persona,
    http.Client? client,
    String? ttsUrl,
    this.recordings = kVoiceClips,
  }) : _client = client ?? http.Client(),
       _ttsUrl = ttsUrl ?? resolveTtsUrl(_ttsConfigured);

  final ClipPlayer player;
  final TtsBackend tts;

  /// Read at speak time, so a persona change applies to the next sentence.
  final PersonaId Function() persona;
  final http.Client _client;
  final String _ttsUrl;

  /// `persona/key` → the file and its volume.
  final Map<String, (String, double)> recordings;

  bool _speaking = false;
  bool _bridgeOff = false;
  int _generation = 0;

  bool get speaking => _speaking;
  bool get bridgeOff => _bridgeOff;

  void _setSpeaking(bool v) {
    if (_speaking == v) return;
    _speaking = v;
    notifyListeners();
  }

  /// The recordings for [parts], or null when a sentence that has to be heard
  /// has none — an answer half in her voice would be worse than one the phone
  /// reads throughout. A sentence is played from its own recording, or from the
  /// one that stands in for it; one that is only worth reading
  /// ([SpeechPart.spare]) stays on the screen.
  List<Clip>? resolveClips(List<SpeechPart> parts) {
    final out = <Clip>[];
    for (final part in parts) {
      final found = [part.key, part.clip].nonNulls
          .map((key) => recordings['${_voiceOf().name}/$key'])
          .nonNulls
          .firstOrNull;
      if (found != null) {
        out.add(Clip(found.$1, found.$2, part.say ?? part.text));
      } else if (!part.optional && !part.spare) {
        return null;
      }
    }
    return out.isEmpty ? null : out;
  }

  /// Who is speaking this utterance: the chosen persona, unless the caller
  /// names one. سالم's chat reads his replies in his voice whatever was picked
  /// for the search screen — a reply from him in her voice is the speaker
  /// changing between the bubble and the sound. Per utterance, never written
  /// to the preference (voice.ts, 3 October).
  PersonaId? _speakingAs;
  PersonaId _voiceOf() => _speakingAs ?? persona();

  /// Say [parts]. Starting a new utterance silences the last.
  Future<void> speak(List<SpeechPart> parts, {PersonaId? persona}) async {
    if (parts.isEmpty) return;
    await stop();
    _speakingAs = persona;
    final mine = ++_generation;

    final clips = resolveClips(parts);
    if (clips != null) {
      _setSpeaking(true);
      final played = await player.playClips(clips);
      if (mine != _generation) return;
      _setSpeaking(false);
      if (played >= clips.length) return;
      // A file that would not play: the phone's voice says that sentence and
      // the rest, not the whole answer again.
      await _speakFallback([
        for (final c in clips.skip(played)) SpeechPart(text: c.text),
      ], mine);
      return;
    }

    if (await _speakLive(parts, mine)) return;
    if (mine != _generation) return;
    await _speakFallback(parts, mine);
  }

  /// One sentence through the bridge, or null for every reason the caller
  /// would do the same thing about.
  Future<Uint8List?> _render(String text) async {
    try {
      final res = await _client
          .post(
            Uri.parse(_ttsUrl),
            headers: const {'content-type': 'application/json'},
            body: jsonEncode({
              'persona': _voiceOf().name,
              'text': forSpeech(text),
            }),
          )
          .timeout(kTtsDeadline);
      if (res.statusCode != 200) {
        // 404 / 503 / 403 cannot change while the app is open — stop asking.
        if (res.statusCode == 404 ||
            res.statusCode == 503 ||
            res.statusCode == 403)
          _bridgeOff = true;
        return null;
      }
      final type = res.headers['content-type'] ?? '';
      // Under 512 bytes is an error page wearing a 200, never audio.
      if (res.bodyBytes.length < 512 || !type.startsWith('audio/')) return null;
      return res.bodyBytes;
    } catch (_) {
      return null;
    }
  }

  /// A sentence per request, as voice.ts does since 3 October: a whole joined
  /// answer was one cache entry nobody else would ever ask for, while a fixed
  /// sentence («أبراج الكويت، في مدينة الكويت…») is paid for once. The echo
  /// (`optional`) is skipped, as on the recorded path. All or nothing: if any
  /// sentence fails the whole answer goes to the device voice, never half in
  /// each.
  Future<bool> _speakLive(List<SpeechPart> parts, int mine) async {
    if (_ttsUrl.isEmpty || _bridgeOff) return false;
    final lines = parts
        .where((p) => !p.optional)
        .map((p) => p.say ?? p.text)
        .toList();
    if (lines.isEmpty) return false;
    final audio = await Future.wait(lines.map(_render));
    if (mine != _generation) return false;
    if (audio.any((a) => a == null)) return false;
    _setSpeaking(true);
    var ok = true;
    for (var i = 0; i < audio.length; i++) {
      if (mine != _generation) break;
      if (!await player.playBytes(audio[i]!)) {
        ok = false;
        break;
      }
      if (i < audio.length - 1) await Future<void>.delayed(kSentenceGap);
    }
    if (mine == _generation) _setSpeaking(false);
    return ok;
  }

  Future<void> _speakFallback(List<SpeechPart> parts, int mine) async {
    final lines = parts
        .map((p) => forSpeech(p.say ?? p.text))
        .where((t) => t.isNotEmpty)
        .toList();
    if (lines.isEmpty) return;
    _setSpeaking(true);
    try {
      await tts.speakLines(lines);
    } catch (_) {
      /* no voice on this device: silence, not an error */
    }
    if (mine == _generation) _setSpeaking(false);
  }

  Future<void> stop() async {
    _generation++;
    _setSpeaking(false);
    await player.stop();
    await tts.stop();
  }

  @override
  void dispose() {
    _client.close();
    super.dispose();
  }
}
