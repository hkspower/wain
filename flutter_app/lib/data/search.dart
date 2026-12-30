/// Port of `src/lib/search.ts` — the ALGORITHM only. Its data (documents,
/// synonyms, stopwords, the «elsewhere in Kuwait» list, how a sentence is
/// read) is generated into `search_data.g.dart`, and
/// `test/search_parity_test.dart` replays the web engine's own answers for
/// some 800 queries, so «faithful» is measured.
///
/// Same pieces, same order, same constants:
///   normalise → the sentence before its words → tokenise → read the query
///   (filler, rewrite, negation, glued words, places we have nothing in) →
///   (exact | declitic | prefix | fuzzy) candidates → BM25 over weighted
///   fields → coverage, kind, area-only, category and pushed-down multipliers.
///
/// Three JavaScript behaviours the port has to reproduce by hand:
///  * `Array.prototype.sort` is STABLE; Dart's `List.sort` is not. Every sort
///    here goes through [_stableSort], or equal scores would swap places.
///  * Maps and Sets iterate in insertion order in both languages, and the
///    score sums depend on it (floating-point addition is not associative),
///    so nothing here uses a hash-ordered collection.
///  * `$1` in a replacement is the pattern's group; Dart takes it as written.
library;

import 'dart:math' as math;

import 'arabic.dart';
import 'categories.g.dart';
import 'models.dart';
import 'search_data.g.dart';
import 'search_doc.dart';

export 'search_doc.dart';

// ── text handling ──────────────────────────────────────────────────────────

final RegExp _harakat = RegExp('[ً-ٰٞ]');
final RegExp _combining = RegExp(r'\p{M}', unicode: true);
final RegExp _nonWord = RegExp(r'[^\p{L}\p{N}]+', unicode: true);
final RegExp _arabicDigit = RegExp('[٠-٩]');
final RegExp _elongated = RegExp(r'(\p{L})\1{2,}', unicode: true);

/// What NFD + «strip combining marks» does to the precomposed Latin letters a
/// catalogue can contain («Cafés»). Dart's core library has no normaliser, and
/// the Arabic half of `normalise` is done by the explicit folds above it, so
/// this covers the only characters that still need it. The parity fixtures
/// include «Cafés», «café» and «Café», and a letter missing here fails them.
const Map<String, String> _latinFold = {
  'à': 'a',
  'á': 'a',
  'â': 'a',
  'ã': 'a',
  'ä': 'a',
  'å': 'a',
  'ā': 'a',
  'ç': 'c',
  'ć': 'c',
  'č': 'c',
  'è': 'e',
  'é': 'e',
  'ê': 'e',
  'ë': 'e',
  'ē': 'e',
  'ę': 'e',
  'ì': 'i',
  'í': 'i',
  'î': 'i',
  'ï': 'i',
  'ī': 'i',
  'ñ': 'n',
  'ń': 'n',
  'ò': 'o',
  'ó': 'o',
  'ô': 'o',
  'õ': 'o',
  'ö': 'o',
  'ō': 'o',
  'ù': 'u',
  'ú': 'u',
  'û': 'u',
  'ü': 'u',
  'ū': 'u',
  'ý': 'y',
  'ÿ': 'y',
  'š': 's',
  'ś': 's',
  'ž': 'z',
  'ź': 'z',
};

String normalise(String value) {
  var s = toStandardArabic(value)
      .toLowerCase()
      .replaceAll(_harakat, '')
      .replaceAll('ـ', '')
      .replaceAll(RegExp('[أإآٱ]'), 'ا')
      .replaceAll('ى', 'ي')
      .replaceAll('ؤ', 'و')
      .replaceAll('ئ', 'ي')
      .replaceAll('ة', 'ه')
      .replaceAllMapped(
        _arabicDigit,
        (m) => '٠١٢٣٤٥٦٧٨٩'.indexOf(m[0]!).toString(),
      );
  final buf = StringBuffer();
  for (final r in s.runes) {
    final ch = String.fromCharCode(r);
    buf.write(_latinFold[ch] ?? ch);
  }
  s = buf
      .toString()
      .replaceAll(_combining, '')
      // A letter held for emphasis («بحرررر») is one letter — see normalise()
      // on the web for why three and not two.
      .replaceAllMapped(_elongated, (m) => m[1]!);
  return _jsTrim(s);
}

/// JavaScript's `trim()` strips the Unicode White_Space set plus U+FEFF; Dart's
/// also strips a slightly different set. A query ending in a no-break space is
/// exactly the input this matters for.
String _jsTrim(String s) {
  bool ws(int c) =>
      c == 0x09 ||
      c == 0x0A ||
      c == 0x0B ||
      c == 0x0C ||
      c == 0x0D ||
      c == 0x20 ||
      c == 0xA0 ||
      c == 0x1680 ||
      (c >= 0x2000 && c <= 0x200A) ||
      c == 0x2028 ||
      c == 0x2029 ||
      c == 0x202F ||
      c == 0x205F ||
      c == 0x3000 ||
      c == 0xFEFF;
  var a = 0, b = s.length;
  while (a < b && ws(s.codeUnitAt(a))) {
    a++;
  }
  while (b > a && ws(s.codeUnitAt(b - 1))) {
    b--;
  }
  return s.substring(a, b);
}

List<String> tokenize(String value) {
  return normalise(value)
      .split(_nonWord)
      .where((t) => t.length > 1 && !kStopwords.contains(t))
      .map((t) => _dropAl(_dropAl(t)))
      .toList();
}

/// Without its «ال»; twice, because «ألعاب» loses the one it begins with, so
/// «الألعاب» has to as well (`dropAl` on the web).
String _dropAl(String t) =>
    t.length > 3 && t.startsWith('ال') ? t.substring(2) : t;

/// The synonym table keyed the way lookups arrive (normalised), colliding
/// entries merged — built once at load, like `SYNONYM_LOOKUP` on the web.
/// Values go through [tokenize], as a typed word does: normalised alone,
/// «ألعاب» kept its «ال» and pointed at a term the index does not hold.
final Map<String, List<String>> _synonymLookup = () {
  final m = <String, List<String>>{};
  kSynonyms.forEach((key, values) {
    final k = normalise(key);
    final merged = <String>[...(m[k] ?? const <String>[])];
    for (final v in values.expand(tokenize)) {
      if (!merged.contains(v)) merged.add(v);
    }
    m[k] = merged;
  });
  return m;
}();

// How a query is read before it is scored — `readQuery` on the web, whose
// comments carry the reasons. Tables are generated as written and folded here.
// Every going-out word is filler too (`FILLER_SET` on the web).
final Set<String> _filler = {
  for (final w in [...kFiller, ...kGoingOut]) normalise(w),
};
final Set<String> _negators = {for (final w in kNegators) normalise(w)};
final Set<String> _want = {for (final w in kWantWords) normalise(w)};
Map<String, List<String>> _foldTable(Map<String, List<String>> table) => {
  for (final e in table.entries)
    normalise(e.key): [for (final v in e.value) ...tokenize(v)],
};
final Map<String, List<String>> _antonyms = _foldTable(kAntonyms);
final Map<String, List<String>> _rewrite = _foldTable(kRewrite);
final List<List<String>> _phrases = [
  for (final p in kElsewherePhrases) [for (final w in p) tokenize(w)[0]],
];

/// What the guide lacks → its nearest kind (`NEAREST` on the web).
final Map<String, String> _nearest = {
  for (final e in kNearest.entries) normalise(e.key): tokenize(e.value)[0],
};

/// Things asked for that the guide has nothing like (`NOT_HERE`).
final Set<String> notHere = {for (final w in kNotHere) normalise(w)};

/// A typed token plus its synonyms (`variantsOf` on the web).
List<String> variantsOf(String token) => _variantsOf(token);

List<String> _variantsOf(String token) {
  final out = <String>[token];
  for (final s in _synonymsOf(token)) {
    if (!out.contains(s)) out.add(s);
  }
  return out;
}

/// The synonyms of a token as typed or as a form of a verb the table holds, or
/// — when it has none — of the word under its clitic: «للبنات» reaches «بنات»
/// (`synonymsOf` on the web).
List<String> _synonymsOf(String token) {
  List<String>? of(String t) {
    for (final f in [t, ..._formsOf(t)]) {
      final s = _synonymLookup[f];
      if (s != null) return s;
    }
    return null;
  }

  return of(token) ?? [for (final t in _declitic(token)) ...?of(t)];
}

final RegExp _verbForm = RegExp('^[انتي]');

/// «نشوف», «تشوفون», «يشوفها» are «أشوف»: the tables hold a verb once, as
/// «I», and a noun without «his/our/your» (`formsOf` on the web).
List<String> _formsOf(String token) {
  List<String> ending(String t, List<String> ends) => [
    for (final e in ends)
      if (t.endsWith(e) && t.length - e.length > 1)
        t.substring(0, t.length - e.length),
  ];
  return [
    if (token.length > 2 && _verbForm.hasMatch(token))
      for (final v in ending(
        'ا${token.substring(token[1] == 'ا' ? 2 : 1)}',
        kEnds,
      )) ...[v, '$vي'],
    if (token.length > 4) ...ending(token, const ['ت', 'نا']),
    for (final t in ending(token, kEnds.sublist(1, 8)))
      if (t.length > 2) t,
  ];
}

List<String> _declitic(String token) {
  final out = <String>[];
  void add(String t) {
    if (t.length > 1 && !out.contains(t) && t != token) out.add(t);
    if (_dropAl(t) != t) add(_dropAl(t));
  }

  for (final p in const [
    'بهال',
    'عهال',
    'بال',
    'وال',
    'فال',
    'كال',
    'لل',
    'عال',
    'هال',
    'بل',
    'عل',
  ]) {
    // «علمي» is science, and not «على مي».
    final least = p == 'بل' || p == 'عل' ? 2 : 1;
    if (token.startsWith(p) && token.length > p.length + least) {
      add(token.substring(p.length));
    }
  }
  for (final p in const ['و', 'ب', 'ل', 'ك', 'ف']) {
    if (token.startsWith(p) && token.length > 3) add(token.substring(1));
  }
  return out;
}

/// Bounded edit distance; two letters swapped are one slip («مطمع»).
int _editDistance(String a, String b, int max) {
  if ((a.length - b.length).abs() > max) return max + 1;
  var before = const <int>[];
  var prev = List<int>.generate(b.length + 1, (i) => i);
  for (var i = 1; i <= a.length; i++) {
    final cur = <int>[i];
    var best = i;
    for (var j = 1; j <= b.length; j++) {
      var v = math.min(
        math.min(prev[j] + 1, cur[j - 1] + 1),
        prev[j - 1] + (a.codeUnitAt(i - 1) == b.codeUnitAt(j - 1) ? 0 : 1),
      );
      if (i > 1 &&
          j > 1 &&
          a.codeUnitAt(i - 1) == b.codeUnitAt(j - 2) &&
          a.codeUnitAt(i - 2) == b.codeUnitAt(j - 1)) {
        v = math.min(v, before[j - 2] + 1);
      }
      cur.add(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    before = prev;
    prev = cur;
  }
  return prev[b.length];
}

// ── index ──────────────────────────────────────────────────────────────────

const _fieldWeight = {'title': 4, 'subtitle': 2, 'keywords': 3, 'body': 1};
const _k1 = 1.2;
const _b = 0.75;

class _Posting {
  final int docIndex;
  final int weighted;
  const _Posting(this.docIndex, this.weighted);
}

class SearchIndex {
  final List<SearchDoc> docs;
  final Map<String, List<_Posting>> _postings;
  final List<int> _docLen;
  final double _avgLen;
  final List<String> _terms;
  final Set<String> _areaTerms;
  final Map<String, String> _categoryTerms;

  SearchIndex._(
    this.docs,
    this._postings,
    this._docLen,
    this._avgLen,
    this._terms,
    this._areaTerms,
    this._categoryTerms,
  );

  factory SearchIndex.build([List<SearchDoc>? list]) {
    final docs = list ?? kSearchDocs;
    final postings = <String, List<_Posting>>{};
    final docLen = <int>[];

    for (var i = 0; i < docs.length; i++) {
      final doc = docs[i];
      final counts = <String, int>{};
      var len = 0;
      void add(String text, int weight) {
        for (final t in tokenize(text)) {
          counts[t] = (counts[t] ?? 0) + weight;
          len += weight;
        }
      }

      add(doc.title, _fieldWeight['title']!);
      add(doc.subtitle, _fieldWeight['subtitle']!);
      add(doc.keywords.join(' '), _fieldWeight['keywords']!);
      add(doc.body, _fieldWeight['body']!);

      docLen.add(len == 0 ? 1 : len);
      counts.forEach((term, weighted) {
        (postings[term] ??= <_Posting>[]).add(_Posting(i, weighted));
      });
    }

    final avgLen =
        docLen.fold<int>(0, (a, b) => a + b) /
        (docLen.isEmpty ? 1 : docLen.length);
    final areaTerms = <String>{};
    // The places' own areas: one that has closed is in one all the same.
    for (final doc in docs) {
      if (doc.area != null) areaTerms.addAll(tokenize(doc.area!));
    }
    final categoryTerms = <String, String>{};
    for (final c in kCategories) {
      for (final t in [...tokenize(c.ar), ...tokenize(c.en)]) {
        categoryTerms[t] = c.id;
      }
    }
    return SearchIndex._(
      docs,
      postings,
      docLen,
      avgLen,
      postings.keys.toList(),
      areaTerms,
      categoryTerms,
    );
  }

  bool hasTerm(String t) => _postings.containsKey(t);

  /// How many documents use a word (`index.postings.get(t)?.length`).
  int docsWith(String t) => _postings[t]?.length ?? 0;

  /// Does a document for which [test] is true use this word?
  bool saidBy(String t, bool Function(SearchDoc) test) =>
      _postings[t]?.any((p) => test(docs[p.docIndex])) ?? false;

  /// The words of the places' areas (`index.areaTerms`).
  Set<String> get areaTerms => _areaTerms;

  /// A category's words to its id (`index.categoryTerms`).
  Map<String, String> get categoryTerms => _categoryTerms;
}

typedef _Cand = ({String term, double boost});

List<_Cand> _candidates(String term, SearchIndex index) {
  if (kElsewhereInKuwait.contains(term) && !index._postings.containsKey(term)) {
    return const [];
  }
  final found = <_Cand>[];
  if (index._postings.containsKey(term)) found.add((term: term, boost: 1.0));
  for (final stripped in _declitic(term)) {
    if (index._postings.containsKey(stripped)) {
      found.add((term: stripped, boost: 0.95));
    }
  }
  // …and the guide's own words glued: «ونادي رياضي» is the only «نادي».
  if (found.isEmpty && term.length > 3) {
    for (final p in const ['و', 'ب', 'ال', 'بال', 'وال', 'لل']) {
      if (index._postings.containsKey(p + term)) {
        found.add((term: p + term, boost: 0.95));
      }
    }
  }
  if (found.isNotEmpty) return found;

  // A word the synonym table knows is not a typo, and under three letters a
  // prefix is a guess too («بر» reached «برد», «برجر»). See candidates() on
  // the web.
  final known = _synonymsOf(term).isNotEmpty;
  if (term.length < 3 && known) return const [];

  final prefix = index._terms.where((t) => t.startsWith(term)).toList();
  if (prefix.isNotEmpty) {
    return prefix.take(12).map((t) => (term: t, boost: 0.82)).toList();
  }

  if (term.length < 4 || known) return const [];

  final max = term.length >= 6 ? 2 : 1;
  final fuzzy = <_Cand>[];
  for (final t in index._terms) {
    // Not onto a short word either: «جديد» → «جيد», the rating word.
    if (t.length < 4) continue;
    final d = _editDistance(term, t, max);
    if (d <= max) fuzzy.add((term: t, boost: d == 1 ? 0.62 : 0.42));
  }
  _stableSort(fuzzy, (a, b) => b.boost.compareTo(a.boost));
  return fuzzy.take(8).toList();
}

/// `Array#sort` keeps the order of what ties; `List.sort` does not.
void stableSort<T>(List<T> list, int Function(T, T) cmp) =>
    _stableSort(list, cmp);

void _stableSort<T>(List<T> list, int Function(T, T) cmp) {
  final decorated = [for (var i = 0; i < list.length; i++) (i, list[i])];
  decorated.sort((x, y) {
    final c = cmp(x.$2, y.$2);
    return c != 0 ? c : x.$1.compareTo(y.$1);
  });
  for (var i = 0; i < list.length; i++) {
    list[i] = decorated[i].$2;
  }
}

/// «مطعمسمك» → «مطعم» + «سمك»: only for a token the index cannot place at
/// all, and only into two known words of three letters or more.
List<String> _splitGlued(String token, SearchIndex index) {
  if (token.length < 5 || _placeable(token, index)) return [token];
  if (index._terms.any((t) => t.startsWith(token))) return [token];
  for (var i = token.length - 3; i >= 3; i--) {
    final left = token.substring(0, i);
    var right = token.substring(i);
    if (right.length > 3 && right.startsWith('ال')) right = right.substring(2);
    if (right.length >= 3 && _known(left, index) && _placeable(right, index)) {
      return [left, right];
    }
  }
  return [token];
}

/// A word the reading can place as it stands: an index term, or in a table
/// (`known` on the web).
bool _known(String t, SearchIndex index) =>
    t.length > 1 &&
    (index._postings.containsKey(t) ||
        _synonymLookup.containsKey(t) ||
        _rewrite.containsKey(t) ||
        _nearest.containsKey(t) ||
        _isFiller(t) ||
        _isWhen(t));

/// …or under the particle glued to it.
bool _placeable(String t, SearchIndex index) =>
    _known(t, index) || _declitic(t).any((d) => _known(d, index));

final RegExp _doubled = RegExp(r'(\p{L})\1', unicode: true);

/// «سووق» — each pair of one letter read as one, only for a token nothing
/// can place and only when that is a word (`undouble` on the web).
String _undouble(String token, SearchIndex index) {
  if (_placeable(token, index)) return token;
  final once = token.replaceAllMapped(_doubled, (m) => m[1]!);
  return _placeable(once, index) ? once : token;
}

final RegExp _vowelLetter = RegExp('[اهيوةى]');
final RegExp _verbPrefix = RegExp('[انيت]');

/// Whether a misspelt-key reading is a GUESS at another word: one letter
/// swapped, not a final vowel letter, a verb prefix, two letters changing
/// places or the next key along (`isGuess` on the web).
bool _isGuess(String typed, String key) {
  if (typed.length != key.length || typed == key) return false;
  String sorted(String s) => (s.split('')..sort()).join();
  if (sorted(typed) == sorted(key)) return false;
  var i = 0;
  while (typed[i] == key[i]) {
    i++;
  }
  if (i == typed.length - 1 &&
      _vowelLetter.hasMatch(typed[i]) &&
      _vowelLetter.hasMatch(key[i])) {
    return false;
  }
  if (i == 0 &&
      _verbPrefix.hasMatch(typed[0]) &&
      _verbPrefix.hasMatch(key[0])) {
    return false;
  }
  return !kKeys.any((row) {
    final a = row.indexOf(typed[i]);
    final b = row.indexOf(key[i]);
    return a >= 0 && b >= 0 && (a - b).abs() == 1;
  });
}

/// «مطعن» read as «مطعم»: a token the index cannot place at all, one letter
/// from a word the synonym table knows (`misspeltKey` on the web).
String _misspeltKey(String token, SearchIndex index) {
  if (token.length < 4 ||
      index._postings.containsKey(token) ||
      _synonymsOf(token).isNotEmpty) {
    return token;
  }
  if (_declitic(token)
      .any((t) => index._postings.containsKey(t) && !_isFiller(t))) {
    return token;
  }
  if (index._terms.any((t) => t.startsWith(token))) return token;
  for (final key in _synonymLookup.keys) {
    if (key.length >= 4 &&
        _editDistance(token, key, 1) <= 1 &&
        !_isGuess(token, key)) {
      return key;
    }
  }
  return token;
}

final Set<String> _goingOut = {for (final w in kGoingOut) normalise(w)};
final Set<String> _nearSet = {for (final w in kNearWords) normalise(w)};
final Set<String> _whenSet = {for (final w in kWhenWords) normalise(w)};
final Set<String> _companySet = {for (final w in kCompanyWords) normalise(w)};
final RegExp _group = RegExp(r'\$(\d)');

/// Folded, its marks taken for spaces, a space at each end (`plain`).
String plain(String query) =>
    ' ${_jsTrim(normalise(query).replaceAll(_nonWord, ' '))} ';

/// The sentence before its words: what is only one thing when it is read whole
/// (`asRead` on the web).
String asRead(String query) {
  var text = plain(query);
  for (final (from, to) in kReadAs) {
    text = text.replaceAllMapped(
      from,
      (m) => to.replaceAllMapped(_group, (g) => m[int.parse(g[1]!)] ?? ''),
    );
  }
  return text;
}

final RegExp _anyLatin = RegExp('[a-z]');

/// Arabic on a Latin keyboard, by its sound («kahwa», «ba7ar»); as typed when
/// the table does not have it, or when it is on its way to a word of the index
/// (`fromLatin` on the web).
String fromLatin(String t, [SearchIndex? index]) =>
    !_anyLatin.hasMatch(t) ||
        _filler.contains(t) ||
        _synonymLookup.containsKey(t) ||
        kNearest.containsKey(t) ||
        (index?._terms.any((x) => x.startsWith(t)) ?? false)
    ? t
    : kSounds[_sounds(t)] ??
          kSounds[_sounds(t.replaceFirst(_latinAl, ''))] ??
          t;

/// «el3yal» is «العيال».
final RegExp _latinAl = RegExp('^[aei]l(?=...)');

final List<(RegExp, String)> _soundRules = [
  (RegExp(r'(.)\1+'), r'$1'),
  (RegExp('kh|5'), 'x'),
  (RegExp('sh'), r'$'),
  (RegExp('ch'), 'c'),
  (RegExp('[gq8]'), 'k'),
  (RegExp('[7]'), 'h'),
  (RegExp('6'), 't'),
  (RegExp('9'), 's'),
  (RegExp(r'[aeiou23]|y$'), ''),
];
final RegExp _lastAh = RegExp(r'[ae]h$');

String _sounds(String t) {
  var s = t.replaceFirst(_lastAh, '');
  for (final (from, to) in _soundRules) {
    s = s.replaceAllMapped(from, (m) => to == r'$1' ? m[1]! : to);
  }
  return s;
}

final RegExp _englishWord = RegExp(r'^(?=.*[a-z])[a-z2-9]{4,}$');

/// «salmiya», «7awally» are areas the guide has, by the English name on its
/// places; and «museums» is «museum» (`fromEnglish` on the web).
List<String> _fromEnglish(String t, SearchIndex index) {
  if (!_englishWord.hasMatch(t) ||
      _synonymLookup.containsKey(t) ||
      _filler.contains(t)) {
    return [t];
  }
  String bare(String w) => _sounds(w).replaceAll('y', '');
  final known = index._postings.containsKey(t);
  // «souq sharq» is a place, by its own name.
  if (index.docs.any(
    (d) => d.kind == 'place' && tokenize(d.keywords.first).contains(t),
  )) {
    return [t];
  }
  for (final d in index.docs) {
    final en = d.kind == 'area' ? tokenize(d.keywords.first) : const <String>[];
    if (en.length == 1 &&
        (en[0] == t ||
            (!known && bare(t).length > 2 && bare(en[0]) == bare(t)))) {
      return tokenize(d.title);
    }
  }
  final one = t.endsWith('s') ? t.substring(0, t.length - 1) : t;
  return [
    !known &&
            one != t &&
            (index._postings.containsKey(one) ||
                _synonymLookup.containsKey(one))
        ? one
        : t,
  ];
}

final RegExp _number = RegExp(r'^\p{N}+$', unicode: true);

/// How many, how old, how long: said around the question, never searched.
bool isCounted(String t) => _number.hasMatch(t) || kCounted.hasMatch(t);

final RegExp _saidToHer = RegExp('^ت..');
final RegExp _clockTower = RegExp(r'^(?:برج|قصر|سيف)$');
final RegExp _afterWord = RegExp(r'^(?:بعد|عقب|قبل)$');
final RegExp _mealOrWork = RegExp(r'^(?:عشا|عشاء|غدا|غداء|فطور|شغل|مدرسه)$');
final RegExp _elder = RegExp(r'^(?:كبير|كبيره|كبار)$');
final RegExp _inYears = RegExp(r'^(?:بالسن|سن)$');

/// A question's tokens, as every reading below takes them (`queryTokens` on
/// the web, whose comment has the sentences behind each rule).
List<String> queryTokens(String query, [SearchIndex? index]) {
  final raw = [for (final t in tokenize(asRead(query))) fromLatin(t, index)];
  final out = <String>[];
  for (var i = 0; i < raw.length; i++) {
    final t = raw[i];
    final next = i + 1 < raw.length ? raw[i + 1] : '';
    final prev = i > 0 ? raw[i - 1] : '';
    if (t == 'الا' ||
        (t == 'لا' && _saidToHer.hasMatch(next)) ||
        (t.length > 1 &&
            (t[0] == 'و' || t[0] == 'ف') &&
            _negators.contains(t.substring(1)))) {
      out.add('مو');
      continue;
    }
    // An hour, or a watch — unless it is the tower with the clock.
    if (_under(t) == 'ساعه' && !raw.any(_clockTower.hasMatch)) continue;
    if (_afterWord.hasMatch(prev) && _mealOrWork.hasMatch(t)) continue;
    // «كبير بالسن»: an age, and not المسجد الكبير.
    if (_elder.hasMatch(t) && _inYears.hasMatch(next)) continue;
    // Home cooking is food, and not a house.
    if (t == 'بيت' && prev == 'اكل') continue;
    // «آيس لاتيه» is a latte, and «آيس كريم» is not.
    if (t == 'ايس' && (_synonymLookup[next]?.contains('قهوه') ?? false)) {
      continue;
    }
    out.add(t);
  }
  return out;
}

final RegExp _underParticle = RegExp(
  '^(?:[بوف]ال|لل|[عه]ال|و(?=.{3})|[بلف](?=.{4}))',
);

/// The word under one glued particle (`under` on the web).
String _under(String t) => t.replaceFirst(_underParticle, '');

final RegExp _verbAsTyped = RegExp(r'^ا(?:مر|با)$');

/// Any of a token's readings in a table: as typed, under its particle, and as
/// the «I» form of the verb it is (`reads` on the web).
bool _reads(String t, Set<String> set) =>
    set.contains(t) ||
    (!_synonymLookup.containsKey(t) &&
        [t, _under(t)].any(
          (w) =>
              set.contains(w) ||
              _formsOf(w)
                  .any((f) => set.contains(f) && !_verbAsTyped.hasMatch(f)),
        ));

bool _isWhen(String t) => _whenSet.contains(t) || _whenSet.contains(_under(t));
bool _isCompany(String t) =>
    _companySet.contains(t) || _companySet.contains(_under(t));

/// A token the query drops beside a real word (`isFiller` on the web).
bool _isFiller(String t) =>
    _reads(t, _filler) ||
    _isCompany(t) ||
    kBored.hasMatch(t) ||
    kCounted.hasMatch(t);

final RegExp _countryWord = RegExp(r'^(?:كويت|k[uw]+ai?t|q8)$');

/// «بالكويت», «kuwait»: the country is where all of it is.
bool _isCountry(String t) => _countryWord.hasMatch(_under(t));

final RegExp _latinWord = RegExp(r'^[a-z]+$');
final RegExp _latinStart = RegExp('^[a-z]');
final RegExp _softLetter = RegExp('[اويىهة]');
final RegExp _softClitic = RegExp('[وبلف]');

/// A reading confident enough to say the document answers that word.
const double _confident = 0.62;

/// «قريب مني» — a question about where the visitor is, which nothing here
/// knows: filler and a word for «near», and nothing else (`isNearOnly` on
/// the web).
bool isNearOnly(String query) {
  final raw = queryTokens(query);
  return raw.isNotEmpty && raw.every(_isFiller) && raw.any(_nearSet.contains);
}

/// The readings of a token with a glued particle taken off, longest prefix
/// first — the engine's own, for the answer's reading of a typed word.
List<String> declitic(String token) => _declitic(token);

/// The words the engine searched for, as it read them — what a hit's
/// [SearchHit.tokens] are a subset of (`readWords` on the web).
List<String> readWords(String query, SearchIndex index) =>
    _readQuery(query, index)?.typed ?? const [];

/// «وين أروح الحين?» — a wish to go out with nothing to search for: every
/// token filler, and one of them a going-out word (`isTopicless` on the web).
final RegExp _vowelEnd = RegExp('[اهةى]');
final Set<String> _nice = {'جديد', 'يديد', 'مختلف'}.map(normalise).toSet();
final RegExp _asksWhat = RegExp(r'^(?:شنو|شلون|كيف)$');

bool isTopicless(String query) {
  final raw = queryTokens(query);
  bool out(String t) =>
      _reads(t, _goingOut) || _isCompany(t) || kBored.hasMatch(t);
  return raw.isNotEmpty &&
      // «شي جديد ما رحت له» asks for somewhere; «الجمعة وين نروح» is the day.
      raw.every(
        (t) =>
            _isFiller(t) ||
            _isWhen(t) ||
            _nice.contains(t) ||
            _isCountry(t) ||
            _under(t) == 'جمعه',
      ) &&
      // «شنو الجو اليوم» asks about the weather, and «شنو» is no wish there.
      raw.any(
        (t) => out(t) && !(raw.contains('جو') && _asksWhat.hasMatch(t)),
      ) &&
      !raw.any(_nearSet.contains);
}

/// How many words of an «elsewhere in Kuwait» name start at [i]; its first
/// word may carry a particle («بابو حليفة»). 0 when none does.
int phraseAt(List<String> words, int i) {
  for (final p in _phrases) {
    if (i + p.length > words.length) continue;
    var fits = true;
    for (var k = 0; k < p.length && fits; k++) {
      fits =
          words[i + k] == p[k] ||
          (k == 0 && _declitic(words[i]).contains(p[k]));
    }
    if (fits) return p.length;
  }
  return 0;
}

final RegExp _gluedAl = RegExp('^[بوفك]ال');
final RegExp _leadingB = RegExp('^ب(?=.{3})');

/// The part of Kuwait a question names that this catalogue has nothing in —
/// «الجهراء», «بسلوى», «صباح السالم» — as the visitor wrote it, without the
/// particle glued to its front; or null (`elsewhereNamed` on the web). The
/// search answers such a question with nothing; this is what lets سالم say
/// why, instead of «ما لقيت شي… جرّب اسم منطقة» to a governorate's name.
/// [emptied]: the areas no open place is in or speaks of, folded.
String? elsewhereNamed(
  String query,
  SearchIndex index, [
  Set<String> emptied = const {},
]) {
  bool elsewhere(String t) =>
      (kElsewhereInKuwait.contains(t) && !index._postings.containsKey(t)) ||
      emptied.contains(t);
  final units = [
    for (final u in query.split(RegExp(r'\s+')))
      if (u.replaceAll(_nonWord, '').isNotEmpty) u.replaceAll(_nonWord, ''),
  ];
  for (final unit in units) {
    final tokens = tokenize(unit);
    if (tokens.isEmpty) continue;
    final t = tokens.first;
    if (elsewhere(t)) return unit;
    if (_declitic(t).any(elsewhere)) {
      // «بالجهراء» → «الجهراء», «للجهراء» → «الجهراء», «بسلوى» → «سلوى».
      if (_gluedAl.hasMatch(unit)) return unit.substring(1);
      if (unit.startsWith('لل')) return 'ال${unit.substring(2)}';
      return unit.substring(1);
    }
  }
  // Two or three words, the first with its particle off: «بابو حليفة».
  final words = [for (final u in units) tokenize(u).firstOrNull ?? ''];
  for (var i = 0; i < units.length; i++) {
    final n = phraseAt(words, i);
    if (n > 0) {
      return [
        units[i].replaceFirst(_leadingB, ''),
        ...units.sublist(i + 1, i + n),
      ].join(' ');
    }
  }
  return null;
}

final RegExp _openNow = RegExp(r'(^|\s)(?:حين|24|متاخر|ليل|لوقت)(\s|$)');
final RegExp _openWord = RegExp(r'^(?:مفتوح|مفتوحه)$');
final RegExp _guestWord = RegExp(
  r'^(?:ضيوف|ضيف|خطار|سياح|سواح|سايح|زوار|اجنبي|اجنبيه|اجانب)$',
);
final RegExp _heatWord = RegExp(r'^(?:حر|حار|[انتي]حتر|شمس|رطوبه|غبار)$');

/// Filler out, «حار» rewritten, negations turned into an opposite and a set
/// of documents to push down, glued words split. Null when the question names
/// a place the catalogue has nothing in (`readQuery` on the web).
({List<String> raw, List<String> typed, Set<int> guess, Set<int> pushedDown})?
_readQuery(String query, SearchIndex index) {
  bool latinTerm(String t) =>
      t != 'al' && _latinStart.hasMatch(t) && index._postings.containsKey(t);
  var raw = [
    for (final t in queryTokens(query, index))
      for (final e in _fromEnglish(t, index))
        for (final u in _splitGlued(_undouble(e, index), index))
          if (!_isWhen(u)) u,
  ];
  // «al» is half a name beside the rest of one, and «the» beside anything else.
  if (raw.length > 1 && !raw.any(latinTerm)) {
    raw = [
      for (final t in raw)
        if (t != 'al') t,
    ];
  }
  // «كافيه مفتوح الحين» is open for business; «مكان مفتوح» is open air.
  if (_openNow.hasMatch(tokenize(query).join(' '))) {
    raw = [
      for (final t in raw)
        if (!_openWord.hasMatch(t)) t,
    ];
  }
  final meaningful = [
    for (var i = 0; i < raw.length; i++)
      if (!_isFiller(raw[i]) ||
          (_reads(raw[i], _want) && i > 0 && _negators.contains(raw[i - 1])))
        raw[i],
  ];
  if (meaningful.isNotEmpty) {
    raw = meaningful;
  } else if (raw.length != 1 ||
      !index.docs.any(
        (d) =>
            tokenize(d.title).contains(raw[0]) ||
            (d.kind == 'place' &&
                d.keywords.any((k) => tokenize(k).join(',') == raw[0])),
      )) {
    raw = [];
  }
  // Half a name — «الكويت», «الجمعة» — is a word to search only beside its
  // other half; beside anything else it is where all of it is, or a day.
  if (raw.length > 1) {
    final all = raw;
    bool named(String t) => index.docs.any(
      (d) => [d.title, d.area ?? '', d.kind == 'place' ? d.keywords.first : '']
          .any((n) {
            final name = tokenize(n);
            return name.any((x) => x.startsWith(t)) &&
                all.any((o) => o != t && _variantsOf(o).any(name.contains));
          }),
    );
    raw = [
      for (final t in raw)
        if ((!_isCountry(t) && _under(t) != 'جمعه') || named(t)) t,
    ];
  }
  // Guests are who is coming, when something else is asked for; alone, they
  // are shown the sights.
  final topic = [
    for (final t in raw)
      if (!_guestWord.hasMatch(_under(t))) t,
  ];
  if (raw.isNotEmpty) raw = topic.isNotEmpty ? topic : const ['سياح'];
  if (raw.length == 1) raw = kAlone[_under(raw[0])] ?? raw;
  raw = [
    for (final t in raw) ...(_rewrite[t] ?? _rewrite[_under(t)] ?? [t]),
  ];

  final pushedDown = <int>{};
  final kept = <String>[];
  for (var i = 0; i < raw.length; i++) {
    if (!_negators.contains(raw[i])) {
      kept.add(raw[i]);
      continue;
    }
    var j = i + 1;
    while (j < raw.length && _reads(raw[j], _want)) {
      j++;
    }
    if (j >= raw.length) break;
    final unwanted = raw[j];
    // «ما يكون حر عليهم» asks for the cool, which is what carries «حر».
    if (_heatWord.hasMatch(unwanted)) {
      kept.addAll(const ['مكيف', 'داخلي']);
      i = j;
      continue;
    }
    // A whole name rules out that place, and not every café.
    var nameLength = 0;
    final name = index.docs.indexWhere((d) {
      final n = tokenize(d.title);
      if (d.kind != 'place' || n.length < 2 || j + n.length > raw.length) {
        return false;
      }
      for (var k = 0; k < n.length; k++) {
        if (raw[j + k] != n[k]) return false;
      }
      nameLength = n.length;
      return true;
    });
    if (name >= 0) {
      pushedDown.add(name);
      i = j + nameLength - 1;
      continue;
    }
    for (final v in _variantsOf(unwanted)) {
      for (final c in _candidates(v, index)) {
        if (c.boost < 0.95) continue;
        for (final p in index._postings[c.term] ?? const <_Posting>[]) {
          pushedDown.add(p.docIndex);
        }
      }
    }
    for (final t in [unwanted, ..._formsOf(unwanted)]) {
      final opposite = _antonyms[t];
      if (opposite != null) {
        kept.addAll(opposite);
        break;
      }
    }
    i = j;
  }
  // The word as typed is kept beside its reading: it is what the answer
  // quotes and what a hit's `tokens` name.
  final typed = kept;
  final nearest = [
    for (final t in kept)
      [t, ..._declitic(t)].map((x) => _nearest[x]).nonNulls.firstOrNull,
  ];
  raw = [
    for (var i = 0; i < kept.length; i++)
      nearest[i] ?? _misspeltKey(kept[i], index),
  ];
  final guess = {
    for (var i = 0; i < raw.length; i++)
      if (nearest[i] != null) i,
  };

  bool elsewhere(String t) =>
      kElsewhereInKuwait.contains(t) && !index._postings.containsKey(t);
  if (raw.any((t) => [t, ..._declitic(t)].any(elsewhere))) return null;
  for (var i = 0; i < raw.length; i++) {
    if (phraseAt(raw, i) > 0) return null;
  }
  return (raw: raw, typed: typed, guess: guess, pushedDown: pushedDown);
}

List<SearchHit> search(
  String query,
  SearchIndex index, {
  int limit = 20,
  List<String>? kinds,
}) {
  final read = _readQuery(query, index);
  if (read == null || read.raw.isEmpty) return const [];
  final raw = read.raw;
  final typed = read.typed;
  final guess = read.guess;
  final pushedDown = read.pushedDown;
  final n = index.docs.length;
  final scores = <int, double>{};
  final hitTerms = <int, Set<String>>{};
  final hitTokens = <int, Set<String>>{};
  // The query words a doc answered with a confident reading — SearchHit.tokens.
  final hitSure = <int, Set<String>>{};
  // …and the ones it answered only through a guess at the typed word.
  final hitGuess = <int, Set<String>>{};
  // One letter added or dropped, and it is a vowel letter, a clitic in front
  // or a Latin «s» at the end (`softEdit` on the web).
  bool softEdit(String a, String b) {
    final long = a.length > b.length ? a : b;
    final short = a.length > b.length ? b : a;
    if (_latinWord.hasMatch(b)) return true;
    // «شاورمه» for «شاورما» (`softEdit` on the web).
    if (a.length == b.length) {
      return a.isNotEmpty &&
          a.substring(0, a.length - 1) == b.substring(0, b.length - 1) &&
          _vowelEnd.hasMatch(a[a.length - 1]) &&
          _vowelEnd.hasMatch(b[b.length - 1]);
    }
    if (long.length != short.length + 1) return false;
    var at = 0;
    while (at < short.length && short[at] == long[at]) {
      at++;
    }
    if (long.substring(0, at) + long.substring(at + 1) != short) return false;
    return _softLetter.hasMatch(long[at]) ||
        (at == 0 && _softClitic.hasMatch(long[0])) ||
        (at == short.length && long[at] == 's');
  }

  bool ownName(int docIndex, String term) {
    final d = index.docs[docIndex];
    return tokenize(d.title).contains(term) ||
        (d.area != null && tokenize(d.area!).contains(term));
  }

  for (var at = 0; at < raw.length; at++) {
    final rawToken = raw[at];
    for (final token in _variantsOf(rawToken)) {
      final isTyped = token == rawToken;
      for (final c in _candidates(token, index)) {
        final postings = index._postings[c.term];
        if (postings == null) continue;
        final idf = math.log(
          1 + (n - postings.length + 0.5) / (postings.length + 0.5),
        );
        for (final p in postings) {
          final dl = index._docLen[p.docIndex].toDouble();
          final tf =
              (p.weighted * (_k1 + 1)) /
              (p.weighted + _k1 * (1 - _b + _b * (dl / index._avgLen)));
          final add = idf * tf * c.boost * (isTyped ? 1 : 0.55);
          scores[p.docIndex] = (scores[p.docIndex] ?? 0) + add;
          (hitTerms[p.docIndex] ??= <String>{}).add(c.term);
          (hitTokens[p.docIndex] ??= <String>{}).add(rawToken);
          final own =
              c.boost > _confident ||
              softEdit(token, c.term) ||
              ownName(p.docIndex, c.term);
          if (c.boost >= _confident && own && !guess.contains(at)) {
            (hitSure[p.docIndex] ??= <String>{}).add(typed[at]);
          } else if ((c.boost >= _confident && guess.contains(at)) ||
              _latinStart.hasMatch(token) ||
              (ownName(p.docIndex, c.term) && c.term[0] == token[0])) {
            // Not by another first letter: «إيراني» was الخيران.
            (hitGuess[p.docIndex] ??= <String>{}).add(typed[at]);
          }
        }
      }
    }
  }

  final areaTokens = raw.where((t) => index._areaTerms.contains(t)).toSet();
  final asksForMore = areaTokens.isNotEmpty && areaTokens.length < raw.length;
  // A question that is ONLY an area — «السالمية» — is answered first by the
  // places that are IN it; a mention in another place's prose is not its
  // area (the web's own-area rule, 8 October).
  final onlyAreaQuery =
      areaTokens.isNotEmpty && areaTokens.length == raw.length;
  bool inArea(SearchDoc doc) {
    final a = doc.area;
    return a != null && tokenize(a).every(areaTokens.contains);
  }

  final wantedCategories = <String>{};
  for (final rawToken in raw) {
    for (final token in _variantsOf(rawToken)) {
      final id = index._categoryTerms[token];
      if (id != null) wantedCategories.add(id);
    }
  }

  final hits = <SearchHit>[];
  scores.forEach((docIndex, score) {
    final doc = index.docs[docIndex];
    if (kinds != null && !kinds.contains(doc.kind)) return;
    final matchedTokens = hitTokens[docIndex] ?? const <String>{};
    final coverage = matchedTokens.length / raw.length;
    final onlyArea = asksForMore && matchedTokens.every(areaTokens.contains);
    final kindBoost = doc.kind == 'place'
        ? 1.15
        : (doc.kind == 'page' ? 0.7 : 1.0);
    hits.add(
      SearchHit(
        doc,
        score *
            (0.65 + 0.35 * math.min(1.0, coverage)) *
            kindBoost *
            (onlyArea ? 0.2 : 1.0) *
            (onlyAreaQuery && inArea(doc) ? 1.5 : 1.0) *
            (doc.category != null && wantedCategories.contains(doc.category)
                ? 1.5
                : 1.0) *
            (pushedDown.contains(docIndex) ? 0.1 : 1.0),
        (hitTerms[docIndex] ?? const <String>{}).toList(),
        (hitSure[docIndex] ?? const <String>{}).toList(),
        hitGuess[docIndex]?.toList(),
      ),
    );
  });

  _stableSort(hits, (a, b) => b.score.compareTo(a.score));
  return hits.take(limit).toList();
}

/// Places in ranked order — what the search and explore screens show.
List<Place> searchPlaces(
  String query,
  SearchIndex index,
  List<Place> all, {
  int limit = 52,
}) {
  final bySlug = {for (final p in all) p.slug: p};
  return [
    for (final h in search(query, index, limit: limit, kinds: const ['place']))
      ?bySlug[h.doc.id.substring('place:'.length)],
  ];
}
