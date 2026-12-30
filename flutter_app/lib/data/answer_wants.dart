/// Port of `src/lib/answer-wants.ts` — what a question is for, when it is not
/// where to go (23 December): a fact about a place («متى يفتح المركز
/// العلمي؟»), which café («قهوة مختصة بالسالمية»), and what is on («شنو صاير
/// هالأسبوع؟»). Only READ here: answer_order.dart hands it on as `wants`, and the
/// answer beside it is what it was before, until the data is wired.
///
/// Words only, no catalogue. The patterns are the web's own
/// (answer_data.g.dart); the readings are replayed in
/// `test/search_parity_test.dart`.
library;

import 'answer_data.g.dart' as w;
import 'search.dart' show declitic, normalise, plain, tokenize;

/// What a question asks for beside a place (`Wants` on the web). The names are
/// the data's own: `hours`, `drive-thru`, `event`.
sealed class Wants {
  const Wants();
}

/// A fact, of the place [slug] when one is meant.
class FactWanted extends Wants {
  final String what;
  final String? slug;
  const FactWanted(this.what, [this.slug]);
}

/// Which café, by its kind and where.
class CafesWanted extends Wants {
  final List<String> tags;
  final String? area;
  final String? slug;
  const CafesWanted(this.tags, {this.area, this.slug});
}

/// What is on, and of which kind when the question says.
class TrendsWanted extends Wants {
  final String? about;
  const TrendsWanted(this.about);
}

/// One word that asks for a fact, for the chat's short replies.
bool asksFact(String word) => w.facts.any((f) => f.$2.hasMatch(word));

final RegExp _space = RegExp(r'\s+');
final RegExp _position = RegExp(
  r'^(?:\p{N}+|واحد|اثنين|ثلاثه|اربعه|خمسه)$',
  unicode: true,
);
final RegExp _costs = RegExp('^[يت]كلف');

/// A fact asked for, and the question without the words that ask for it.
/// `sure` when the words ask for nothing else (`factAsked` on the web).
({String what, String rest, bool sure})? factAsked(String query) {
  final units = query
      .replaceFirst(w.opening, 'دوام')
      .replaceFirst(w.carSpot, 'مواقف')
      .split(_space)
      .where((u) => u.isNotEmpty)
      .toList();
  final fold = [for (final u in units) tokenize(u).firstOrNull ?? ''];
  final cost = fold.contains('كم');
  String? read(List<(String, RegExp)> list, int i) {
    final t = fold[i];
    // «رقم ٣», «رقم واحد» is a position in a list.
    if (t == 'رقم' &&
        i + 1 < units.length &&
        _position.hasMatch(plain(units[i + 1]).trim())) {
      return null;
    }
    // «كم يكلف المركز العلمي»; without the «كم», «ما يكلف» is cheap.
    if (identical(list, w.facts) && cost && _costs.hasMatch(t)) return 'entry';
    final said = [t, ...declitic(t)];
    for (final (what, re) in list) {
      if (said.any(re.hasMatch)) return what;
    }
    return null;
  }

  for (final (list, sure) in [(w.facts, true), (w.aboutAPlace, false)]) {
    final said = [for (var i = 0; i < fold.length; i++) read(list, i)];
    final what = said.nonNulls.firstOrNull;
    if (what == null) continue;
    bool day(int i) =>
        what == 'hours' &&
        (w.day.hasMatch(fold[i])
            ? i > 0 && (said[i - 1] != null || fold[i - 1] == 'يوم')
            : declitic(fold[i]).any(w.day.hasMatch));
    return (
      what: what,
      sure: sure,
      rest: [
        for (var i = 0; i < units.length; i++)
          if (said[i] == null &&
              read(w.aboutAPlace, i) == null &&
              !(w.withIt[what]?.hasMatch(fold[i]) ?? false) &&
              !day(i))
            units[i],
      ].join(' '),
    );
  }
  return null;
}

/// What kind of café the question's words name, in the data's own words.
List<String> cafeTags(List<String> tokens) => [
  for (final (tag, re) in w.cafeTags)
    if (tokens.any((t) => [t, ...declitic(t)].any(re.hasMatch))) tag,
];

final RegExp _nonWord = RegExp(r'[^\p{L}\p{N}]+', unicode: true);

/// «شنو صاير بالكويت؟», «وين نخيّم؟», «شنو الترند؟» (`trendAsked` on the web).
TrendsWanted? trendAsked(String query) {
  final text =
      ' ${normalise(query).split(_nonWord).where((x) => x.isNotEmpty).join(' ')} ';
  for (final (about, re) in w.trends) {
    if (re.hasMatch(text)) return TrendsWanted(about);
  }
  return null;
}
