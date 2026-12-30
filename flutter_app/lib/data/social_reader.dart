/// Port of `src/lib/social.ts` — the things people say to a person and not to a
/// search box, read the same way by the search screen (answer_order.dart) and
/// by سالم's chat (salem_followup.dart). The web file carries the reasons; the
/// phrases, with the ones said to a woman and to several, are generated from it
/// (social_data.g.dart).
///
/// Replayed against the web's own readings in `test/search_parity_test.dart`
/// and `test/salem_followup_test.dart`.
library;

import 'search.dart' show normalise;
import 'social_act.dart';
import 'social_data.g.dart' as w;

final RegExp _nonWord = RegExp(r'[^\p{L}\p{N}]+', unicode: true);
final RegExp _space = RegExp(r'\s+');

List<String> splitWords(String folded) =>
    folded.split(_nonWord).where((x) => x.isNotEmpty).toList();

/// A folded word and the typed unit it came from, so the part of a question
/// left after its greeting is handed on in the visitor's own spelling.
typedef Word = ({String w, int unit});

({List<Word> words, List<String> units}) wordsOf(String message) {
  final units = message.split(_space).where((u) => u.isNotEmpty).toList();
  final words = <Word>[
    for (var unit = 0; unit < units.length; unit++)
      for (final x in splitWords(normalise(units[unit]))) (w: x, unit: unit),
  ];
  return (words: words, units: units);
}

final RegExp _joiningWa = RegExp('^و');

/// A phrase, or one joined on to what came before it: «هلا ومرحبا».
SocialAct? _phraseOf(List<String> words, int from, int to) {
  final key = words.sublist(from, to).join(' ');
  return w.socialPhrases[key] ??
      (from > 0 ? w.socialPhrases[key.replaceFirst(_joiningWa, '')] : null);
}

/// The social phrase starting at [i], longest first.
(SocialAct, int)? _phraseAt(List<String> words, int i) {
  final most = words.length - i;
  for (
    var len = w.longestPhrase < most ? w.longestPhrase : most;
    len >= 1;
    len--
  ) {
    final act = _phraseOf(words, i, i + len);
    if (act != null) return (act, len);
  }
  return null;
}

/// The social phrase ending at [j] (exclusive), longest first.
(SocialAct, int)? _phraseBefore(List<String> words, int j, int from) {
  final most = j - from;
  for (
    var len = w.longestPhrase < most ? w.longestPhrase : most;
    len >= 1;
    len--
  ) {
    final act = _phraseOf(words, j - len, j);
    if (act != null) return (act, len);
  }
  return null;
}

final RegExp _alOrWa = RegExp('^(ال|و)');

/// What a whole message is, wherever in it the words are: somebody in distress,
/// praise of her, or what this guide does not help with (`wholeAct` on the web).
SocialAct? wholeAct(List<String> words) {
  final text = words.join(' ');
  if (w.distress.hasMatch(text)) return SocialAct.care;
  if (w.praise.hasMatch(text)) return SocialAct.thanks;
  return w.girls.hasMatch(text) ||
          words.any((x) => w.notOurs.contains(x.replaceFirst(_alOrWa, '')))
      ? SocialAct.no
      : null;
}

/// Only greetings, thanks and «تمام» are taken off a message that goes on
/// to say something else — «لا أبي شي مو غالي» is not a «no».
bool peelable(List<SocialAct> acts) =>
    acts.every((a) => kOpeners.contains(a) || w.silent.contains(a));

typedef Frame = ({List<SocialAct> lead, List<SocialAct> trail, int i, int j});

/// What is said to a person at the front and the back of a message, and
/// where the message itself starts and ends ([Frame.i], [Frame.j] — exclusive).
/// Every act is noted; the caller decides what to take off (`socialFrame` on
/// the web).
Frame socialFrame(List<String> words) {
  final all = _frame(words, true);
  return all.i >= all.j ? all : _frame(words, false);
}

final RegExp _whichOf = RegExp(r'^(واحد|وحده|مكان|شي|يوم|وقت|ساعه|محل)$');

Frame _frame(List<String> words, bool around) {
  bool address(String x) =>
      w.vocative.contains(x) || (around && w.around.contains(x));
  // `${w[i + 1]}` past the end is «undefined» on the web: no match either way.
  String at(int i) => i < words.length ? words[i] : 'undefined';
  String pair(int a) => '${words[a]} ${at(a + 1)}';
  final lead = <SocialAct>[];
  var i = 0;
  while (i < words.length) {
    // «أي واحد أكبر؟» is which one, and no «yes».
    if (words[i] == 'اي' && _whichOf.hasMatch(at(i + 1))) break;
    final p = _phraseAt(words, i);
    // A word said to a person gives way to the phrase after it when that
    // reads more of the message («انت شنو تسوين»).
    final after = p != null && p.$2 > 1 && address(words[i])
        ? _phraseAt(words, i + 1)
        : null;
    if (p != null && !(after != null && after.$2 >= p.$2)) {
      lead.add(p.$1);
      i += p.$2;
    } else if (address(words[i]) && !w.oneThing.hasMatch(pair(i))) {
      i += 1;
    } else {
      break;
    }
  }
  final trail = <SocialAct>[];
  var j = words.length;
  while (j > i) {
    final p = _phraseBefore(words, j, i);
    if (j - 1 > i &&
        (p == null || p.$2 == 1) &&
        w.oneThing.hasMatch(pair(j - 2))) {
      break;
    }
    if (p != null) {
      trail.insert(0, p.$1);
      j -= p.$2;
    } else if (address(words[j - 1])) {
      j -= 1;
    } else {
      break;
    }
  }
  return (lead: lead, trail: trail, i: i, j: j);
}

/// The acts a greeting said beside them is still answered with.
const Set<SocialAct> _greeted = {
  SocialAct.how,
  SocialAct.who,
  SocialAct.help,
  SocialAct.notShouq,
};

/// Of several acts in one message, the one that is answered, and the
/// greeting that opens it when the act is one a greeting goes with
/// (`socialAct` on the web).
({SocialAct act, SocialAct? opener}) socialAct(List<SocialAct> acts) {
  // «يا سالم» alone — a vocative with nothing said: a hello.
  if (acts.isEmpty) return (act: SocialAct.greet, opener: null);
  final act = w.priority.firstWhere(acts.contains);
  final greeting = acts.where(kOpeners.contains).firstOrNull;
  return (act: act, opener: _greeted.contains(act) ? greeting : null);
}

const Set<SocialAct> _saidBack = {
  SocialAct.thanks,
  SocialAct.afia,
  SocialAct.how,
};

/// A message read for what is said to a person: all of it ([social]), or a
/// greeting in front of a question ([opener], with the question left in the
/// visitor's own spelling as [rest]), or nothing of the kind (`readSocial` on
/// the web). [said] is a thanks taken off a message that goes on, for when the
/// rest finds nothing. The chat and the search screen both read a message this
/// way first.
({
  ({SocialAct act, SocialAct? opener})? social,
  SocialAct? opener,
  SocialAct? said,
  String rest,
})
readSocial(String message) {
  final text = message.trim();
  final parsed = wordsOf(text);
  final words = [for (final x in parsed.words) x.w];
  if (words.isEmpty)
    return (social: null, opener: null, said: null, rest: text);
  final whole = wholeAct(words);
  if (whole != null) {
    return (
      social: (act: whole, opener: null),
      opener: null,
      said: null,
      rest: '',
    );
  }
  final frame = socialFrame(words);
  var lead = frame.lead;
  final trail = frame.trail;
  var i = frame.i;
  var j = frame.j;
  if (i >= j) {
    return (
      social: socialAct([...lead, ...trail]),
      opener: null,
      said: null,
      rest: '',
    );
  }
  if (!peelable(lead)) {
    i = 0;
    lead = const [];
  }
  if (!peelable(trail)) j = words.length;
  if (i == 0 && j == words.length) {
    return (social: null, opener: null, said: null, rest: text);
  }
  final keptUnits = {for (final x in parsed.words.sublist(i, j)) x.unit};
  final opener = lead.where(kOpeners.contains).firstOrNull;
  return (
    social: null,
    opener: i > 0 ? opener : null,
    said: [...lead, ...trail].where(_saidBack.contains).firstOrNull,
    rest: [
      for (var u = 0; u < parsed.units.length; u++)
        if (keptUnits.contains(u)) parsed.units[u],
    ].join(' '),
  );
}

final RegExp _you = RegExp(r'^(انت|انتي|انتو)$');
final RegExp _youDo = RegExp(r'^ت\S{2,}ين$');

/// Said to her, with nothing in it to look for: «إنتي صج؟» asks who she is,
/// «تتكلمين إنجليزي؟» what she does (`addressed` on the web).
SocialAct? addressed(String message) {
  final words = splitWords(normalise(message));
  return words.any(_you.hasMatch)
      ? SocialAct.who
      : words.any(_youDo.hasMatch)
      ? SocialAct.help
      : null;
}
