/// What a question still being typed is heading for: the port of the web's
/// src/lib/suggest.ts, whose comments carry the reasons («improve search»,
/// 23 December). Checked against the web's own answers, letter by letter, in
/// test/typing_test.dart.
library;

import 'categories.g.dart';
import 'models.dart';
import 'search.dart';
import 'search_data.g.dart';

/// A row under the box while it is being typed in.
sealed class Idea {
  final String text;
  const Idea(this.text);
}

/// A place by its name: the row opens it.
class PlaceIdea extends Idea {
  final String slug;
  const PlaceIdea(super.text, this.slug);
}

/// The whole question with the word finished in it. [count] is how many places
/// it finds, only where the question is that one word.
class WordIdea extends Idea {
  final int? count;
  const WordIdea(super.text, [this.count]);
}

/// The question to ask the engine meanwhile, and the rows to offer.
typedef Reading = ({String query, List<Idea> ideas});

const _topics = [
  'قهوة', 'مطعم', 'بحر', 'كافيه', 'مول', 'سوق', 'عشا', 'غدا', 'ريوق', //
  'حديقة', 'متحف', 'ملاهي', 'ألعاب', 'عيال', 'شاطئ', 'سمك', 'برجر', 'شيشة',
  'تمشية', 'سهرة', 'شاي', 'كرك', 'حلويات', 'مسجد', 'أبراج', 'تراث', 'غروب',
  'جزيرة', 'مزارع', 'شاليه', 'أكل كويتي', 'تخييم', 'تصوير', 'فن', 'مسرح',
  'كتب', 'سينما', 'كوفي', 'مقهى', 'كورنيش',
];
const _qualities = [
  ('هادي', 'هادية'),
  ('رخيص', 'رخيصة'),
  ('مكيّف', 'مكيّفة'),
  ('داخلي', 'داخلية'),
  ('برا', null),
  ('ببلاش', null),
  ('رومانسي', 'رومانسية'),
  ('راقي', 'راقية'),
];
const _tails = [
  'على البحر',
  'عالبحر',
  'مع العيال',
  'للعيال',
  'حق العيال',
  'مع الربع',
  'مع الأهل',
  'بالليل',
];
const _latin = {
  'coffee': 'قهوة',
  'gahwa': 'قهوة',
  'kahwa': 'قهوة',
  'qahwa': 'قهوة',
  'cafe': 'كافيه',
  'restaurant': 'مطعم',
  'mat3am': 'مطعم',
  'food': 'مطعم',
  'sea': 'بحر',
  'ba7ar': 'بحر',
  'bahar': 'بحر',
  'beach': 'شاطئ',
  'mall': 'مول',
  'souq': 'سوق',
  'souk': 'سوق',
  'market': 'سوق',
  'park': 'حديقة',
  'museum': 'متحف',
  'mosque': 'مسجد',
  'breakfast': 'ريوق',
  'lunch': 'غدا',
  'dinner': 'عشا',
  'burger': 'برجر',
  'fish': 'سمك',
  'kids': 'عيال',
  'shisha': 'شيشة',
  'tea': 'شاي',
  'karak': 'كرك',
  'dessert': 'حلويات',
  'island': 'جزيرة',
  'camping': 'تخييم',
  'games': 'ألعاب',
  '3ayal': 'عيال',
};
final _kindsOfPlace = {
  for (final w in const [
    'سوق', 'شاطئ', 'شارع', 'مركز', 'متحف', 'حديقة', 'بيت', 'برج', 'أبراج', //
    'قصر', 'مجمع', 'مدينة', 'مقاهي', 'كافيهات', 'souq', 'street', 'mall',
  ])
    normalise(w),
};
final _around = {
  for (final w in [
    ...kFiller,
    ...kWantWords,
    ...kStopwords,
    'ع', 'او', 'حق', 'مكان', 'اماكن', 'الخير', 'بالخير', 'al', //
  ])
    normalise(w),
};

enum _Kind { topic, quality, area }

class _Word {
  final String text;
  final String? her;

  /// Folded, without «ال».
  final String key;
  final String? herKey;
  final _Kind kind;
  final List<String> latin;
  const _Word(
    this.text,
    this.her,
    this.key,
    this.herKey,
    this.kind,
    this.latin,
  );
}

class _Name {
  final String slug;
  final String text;

  /// Its words, folded, with their «ال»: one list for each language it is in.
  final List<List<String>> keys;
  const _Name(this.slug, this.text, this.keys);
}

/// What half a word is read against. Made once for a set of places.
class Words {
  final List<_Word> _words;
  final List<_Name> _names;
  Words._(this._words, this._names);

  factory Words.of(List<Place> places) {
    final words = <_Word>[];
    void add(
      _Kind kind,
      String text, [
      String? her,
      List<String> latin = const [],
    ]) {
      final key = _bare(normalise(text));
      if (words.any((w) => w.key == key)) return;
      words.add(
        _Word(text, her, key, her == null ? null : normalise(her), kind, latin),
      );
    }

    for (final t in _topics) {
      add(_Kind.topic, t, null, [
        for (final e in _latin.entries)
          if (e.value == t) e.key,
      ]);
    }
    for (final c in kCategories) {
      add(_Kind.topic, c.ar);
    }
    for (final (him, her) in _qualities) {
      add(_Kind.quality, him, her);
    }
    final areas = <String, ({String latin, int n})>{};
    for (final p in places) {
      areas[p.areaAr] = (latin: p.area, n: (areas[p.areaAr]?.n ?? 0) + 1);
    }
    final byMany = areas.entries.toList();
    stableSort(byMany, (a, b) => b.value.n.compareTo(a.value.n));
    for (final e in byMany) {
      add(_Kind.area, e.key, null, [
        _split(e.value.latin).where((w) => w != 'al').join(),
      ]);
    }
    double weight(Place p) => (p.featured ? 1 : 0) + (p.rating ?? 4) / 5;
    final sorted = [...places];
    stableSort(sorted, (a, b) => weight(b).compareTo(weight(a)));
    return Words._(words, [
      for (final p in sorted)
        _Name(p.slug, p.nameAr, [
          _split(p.nameAr),
          [
            for (final w in _split(p.name))
              if (w != 'the' && w != 'al') w,
          ],
        ]),
    ]);
  }
}

final _notWord = RegExp(r'[^\p{L}\p{N}]+', unicode: true);
final _space = RegExp(r'\s+');
final _endsInSpace = RegExp(r'\s$');
final _allLatin = RegExp(r'^[a-z0-9]+$');
final _figure = RegExp(r'^\p{N}$', unicode: true);

/// The words whose «هادي» is «هادية»: a feminine one, typed with its ة or a ه,
/// and anything plural. Not every ه: «كافيه» and «شاليه» are not.
final _endsHers = RegExp(r'(?:ة|ات)$');
final _hers = {
  for (final t in [
    for (final t in _topics)
      if (t.endsWith('ة')) t,
    'طلعة', 'جلسة', 'قعدة', 'مطاعم', 'أماكن', 'شواطئ', 'ألعاب', 'مقاهي', //
    'قهاوي',
    'ملاهي',
    'حدائق',
    'متاحف',
    'أسواق',
    'مزارع',
    'أبراج',
    'سينما',
    'كتب',
  ])
    _bare(normalise(t)),
};
bool _isHers(String word) =>
    _endsHers.hasMatch(word) || _hers.contains(_bare(normalise(word)));

String _bare(String w) =>
    w.length > 3 && w.startsWith('ال') ? w.substring(2) : w;
List<String> _split(String s) => [
  for (final w in normalise(s).split(_notWord))
    if (w.isNotEmpty) w,
];

final Set<String> _meanings = {for (final k in kSynonyms.keys) ...tokenize(k)};

/// Is this a word already, and not the start of one?
bool _isWord(String folded, Words list) {
  if (_around.contains(folded)) return true;
  bool own(String t) =>
      _meanings.contains(t) ||
      list._words.any(
        (w) => w.key == t || w.herKey == t || w.latin.contains(t),
      ) ||
      list._names.any((n) => n.keys.any((k) => k.any((w) => _bare(w) == t)));
  final tokens = tokenize(folded);
  return tokens.isNotEmpty &&
      tokens.every((t) => own(t) || declitic(t).any(own));
}

/// What is joined onto the front of a word: «بالس» is «بال» and the start of one.
const _joined = [
  '', 'وبال', 'بال', 'عال', 'فال', 'وال', 'لل', 'ال', 'ب', 'ل', 'ع', 'و', //
];

/// The finished word with it: «بالس» on its way to «السالمية» is «بالسالمية».
String _join(String joined, String word) {
  final al = word.startsWith('ال');
  final stem = al ? word.substring(2) : word;
  if (joined.isEmpty) return word;
  if (joined == 'ل' && al) return 'لل$stem';
  if (joined.length == 1) return al ? '$joinedال$stem' : '$joined$stem';
  return '$joined$stem';
}

const _maxWords = 3;
const _maxNames = 4;

/// Read the typing. [find] is the engine's places for a question, best first,
/// and none when the answer would own up to lacking a word of it.
Reading readTyping(
  String typed,
  Words list,
  SearchIndex index,
  List<Place> Function(String) find,
) {
  final text = typed.replaceAll(_space, ' ').trimLeft();
  final said = [
    for (final w in text.trimRight().split(' '))
      if (w.isNotEmpty) w,
  ];
  final last = said.isEmpty ? '' : said.last;
  final half = _split(last).join();
  final Reading plain = (query: text.trim(), ideas: const []);
  // «ههههه» folds to one letter and is not the start of a word; a figure is a
  // whole one.
  if (half.isEmpty ||
      _endsInSpace.hasMatch(text) ||
      (half.length < 2 && (last.length > 2 || _figure.hasMatch(half)))) {
    return plain;
  }

  final before = said.sublist(0, said.length - 1);
  final head = [for (final w in before) normalise(w)];
  final about = [
    for (final w in head)
      if (!_around.contains(w)) _bare(w),
  ];
  final stem = half.length > 2 && half.startsWith('ال')
      ? half.substring(2)
      : half;
  final latin = _allLatin.hasMatch(half);
  // «السي» is not «سي», which is «sea» in Arabic letters.
  final done = _isWord(half, list) && stem != 'سي';
  final around = _around.contains(half);
  if ((_joined.contains(half) && half.length > 1) ||
      (latin && half.length < 2)) {
    return (query: before.join(' '), ideas: const []);
  }
  if (around && before.isNotEmpty) return plain;

  // The places this is the start of.
  final named = <({_Name name, double at})>[];
  if (!around) {
    for (final name in list._names) {
      for (final key in name.keys) {
        if (about.any((w) => !key.any((k) => _bare(k) == w))) continue;
        final i = key.indexWhere(
          (k) =>
              !about.contains(_bare(k)) &&
              (k.startsWith(half) || _bare(k).startsWith(stem)),
        );
        if (i < 0) continue;
        final kind = key.length > 1 && _kindsOfPlace.contains(_bare(key[0]));
        final at =
            (kind ? (i > 0 ? i - 1.0 : 0.6) : i.toDouble()) +
            (key[i].startsWith(half) ? 0 : 0.2);
        if (i > 1 &&
            about.length < i &&
            (half.length < 3 || (done && _bare(key[i]) != stem))) {
          continue;
        }
        named.add((name: name, at: at));
        break;
      }
    }
  }
  stableSort(named, (a, b) => a.at.compareTo(b.at));
  final lead = named.isNotEmpty && named.first.at < 0.5
      ? named.first.name
      : null;

  // The words it may be, with the area each one asks for.
  final words = <String, String?>{};
  void offer(String w, [String? area]) {
    if (normalise(w) != normalise(text) && !words.containsKey(w)) {
      words[w] = area;
    }
  }

  if (!latin) {
    final prev = head.isEmpty ? '' : head.last;
    final led = const ['علي', 'ع', 'مع', 'حق'].contains(prev);
    if (half.length > 1 || led) {
      final n = led ? 2 : 1;
      final tail = said.sublist(said.length < n ? 0 : said.length - n);
      final front = said.sublist(0, said.length < n ? 0 : said.length - n);
      for (final t in _tails) {
        if (normalise(t)
            .startsWith([for (final w in tail) normalise(w)].join(' '))) {
          offer([...front, t].join(' '));
        }
      }
    }
    final her = before.isNotEmpty && _isHers(before.last);
    for (final w in list._words) {
      for (final joined in _joined) {
        if (!half.startsWith(joined)) continue;
        final rest = half.substring(joined.length);
        if (rest.isEmpty ||
            !(w.key.startsWith(rest) ||
                (her && (w.herKey?.startsWith(rest) ?? false)))) {
          continue;
        }
        if (w.kind == _Kind.area) {
          final al = w.text.startsWith('ال');
          if (led ||
              (joined.endsWith('ال') && !al) ||
              (joined == 'لل' && !al)) {
            continue;
          }
          final least = done
              ? 3
              : joined.length == 1 || (joined.isEmpty && about.isNotEmpty)
              ? 2
              : 1;
          if (rest.length < least) continue;
        } else if (w.kind == _Kind.quality) {
          if (joined.isNotEmpty || led || named.isNotEmpty) continue;
        } else if (joined == 'و') {
          if (about.isEmpty || about.contains(_bare(w.key))) continue;
        } else if (about.isNotEmpty ||
            led ||
            (joined.isNotEmpty &&
                (joined != 'ال' || rest.length < 2 || w.text.contains(' ')))) {
          continue;
        }
        offer(
          [...before, _join(joined, her ? w.her ?? w.text : w.text)].join(' '),
          about.isNotEmpty && w.kind == _Kind.area ? w.text : null,
        );
        break;
      }
    }
  } else if (about.isEmpty) {
    for (final w in list._words) {
      if (w.latin.any((l) => l.startsWith(half) && l != half)) {
        offer([...before, w.text].join(' '));
      }
    }
  }

  final ideas = <Idea>[];
  for (final MapEntry(key: w, value: area) in words.entries) {
    if (ideas.length == _maxWords) break;
    if (named.any((n) => n.name.text == w) ||
        (w == 'مطاعم' && words.containsKey('مطعم'))) {
      continue;
    }
    final found = find(w);
    if (found.isEmpty ||
        (area != null && !found.take(3).any((p) => p.areaAr == area))) {
      continue;
    }
    ideas.add(about.isNotEmpty ? WordIdea(w) : WordIdea(w, found.length));
  }
  final places = [
    for (final n in named.take(_maxNames)) PlaceIdea(n.name.text, n.name.slug),
  ];
  final rows = lead != null && half.length > 2
      ? [...places, ...ideas]
      : [...ideas, ...places];

  Reading as(String query) => (query: query, ideas: rows);
  if (half.length < 2) return as(before.join(' '));
  if (done || rows.isEmpty) return as(plain.query);
  final first = ideas.isEmpty ? null : ideas.first.text;
  final prose =
      stem.length > 2 && tokenize(half).every((t) => index.docsWith(t) > 2);
  final several =
      named.where((n) => n.at < 0.5).length > 1 && stem.length > 2 && !prose;
  if (lead != null && !several && (half.length > 2 || first == null)) {
    return as(lead.text);
  }
  if (first != null && !prose && lead == null) return as(first);
  return as(
    named.isNotEmpty && first == null && !prose && !several
        ? named.first.name.text
        : plain.query,
  );
}
