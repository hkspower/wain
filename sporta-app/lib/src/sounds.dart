import 'dart:async';

import 'package:audioplayers/audioplayers.dart';

import 'palette.dart';

/// Two taps are never closer than this, however fast the words come.
const tickGap = 85;

/// When the taps fall: with the words, but not on the last one (the two notes that end the answer follow it).
List<int> ticksOf(List<int> delays) {
  final at = <int>[];
  for (final d in delays.take(delays.isEmpty ? 0 : delays.length - 1)) {
    if (at.isEmpty || d - at.last >= tickGap) at.add(d);
  }
  return at;
}

/// What the assistant sounds like: a note when a question is sent, soft taps while the answer is typed, two notes when it is
/// complete, two falling ones when the shop could not be reached. The files are made from the website's recipe
/// (sporta-web/scripts/make-ai-sounds.mjs), so both sound alike.
abstract class Sounds {
  bool on = true;
  final _taps = <Timer>[];

  /// Plays one of `sent`, `tick`, `answer`, `failed`. Never throws: a phone that cannot play a sound still answers.
  void emit(String name);

  void play(String name) {
    if (on) emit(name);
  }

  /// The taps of one answer.
  void type(List<int> delays) {
    hush();
    if (!on) return;
    for (final ms in ticksOf(delays)) {
      _taps.add(Timer(Duration(milliseconds: ms), () => play('tick')));
    }
  }

  /// Takes away the taps that have not been heard yet.
  void hush() {
    for (final t in _taps) {
      t.cancel();
    }
    _taps.clear();
  }
}

/// No sound at all (tests, and a phone where the player cannot start).
class NoSounds extends Sounds {
  @override
  void emit(String name) {}
}

/// The phone's own player. The sounds are effects beside whatever the shopper is listening to: they mix with it, they never take
/// the audio focus, and an iPhone's silent switch silences them.
class PhoneSounds extends Sounds {
  final _pools = <String, Future<AudioPool?>>{};
  Future<void>? _ready;
  final _files = AudioCache(prefix: assetPath(''));

  Future<void> _prepare() => _ready ??= AudioPlayer.global.setAudioContext(AudioContext(
        iOS: AudioContextIOS(category: AVAudioSessionCategory.ambient, options: const {}),
        android: const AudioContextAndroid(
          contentType: AndroidContentType.sonification,
          usageType: AndroidUsageType.assistanceSonification,
          audioFocus: AndroidAudioFocus.none,
        ),
      ));

  Future<AudioPool?> _pool(String name) async {
    try {
      await _prepare();
      return await AudioPool.createFromAsset(path: 'sounds/$name.wav', maxPlayers: name == 'tick' ? 3 : 1, audioCache: _files);
    } catch (_) {
      return null;
    }
  }

  @override
  void emit(String name) {
    unawaited(() async {
      try {
        final pool = await (_pools[name] ??= _pool(name));
        await pool?.start();
      } catch (_) {}
    }());
  }
}
