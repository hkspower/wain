/// Port of `src/lib/search.ts` — the ALGORITHM only. Its data (documents,
/// synonyms, stopwords, the «elsewhere in Kuwait» list) is generated into
/// `search_data.g.dart`, and `test/search_parity_test.dart` replays the web
/// engine's own answers for ~200 queries, so «faithful» is measured.
///
/// Same pieces, same order, same constants:
///   normalise → tokenise → read the query (filler, rewrite, negation, glued
///   words, places we have nothing in) → (exact | declitic | prefix | fuzzy)
///   candidates → BM25 over weighted fields → coverage, kind, area-only,
///   category and pushed-down multipliers.
///
/// Two JavaScript behaviours the port has to reproduce by hand:
///  * `Array.prototype.sort` is STABLE; Dart's `List.sort` is not. Every sort
///    here goes through [_stableSort], or equal scores would swap places.
///  * Maps and Sets iterate in insertion order in both languages, and the
///    score sums depend on it (floating-point addition is not associative),
///    so nothing here uses a hash-ordered collection.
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
      .map((t) => (t.length > 3 && t.startsWith('ال')) ? t.substring(2) : t)
      .toList();
}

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
final List<List<String>> _phrasePairs = [
  for (final pair in kElsewherePhrases) [for (final w in pair) tokenize(w)[0]],
];

/// A typed token plus its synonyms (`variantsOf` on the web).
List<String> variantsOf(String token) => _variantsOf(token);

List<String> _variantsOf(String token) {
  final out = <String>[token];
  for (final s in _synonymsOf(token)) {
    if (!out.contains(s)) out.add(s);
  }
  return out;
}

/// The synonyms of a token as typed, or — when it has none — of the word
/// under its clitic: «للبنات» reaches «بنات» (`synonymsOf` on the web).
List<String> _synonymsOf(String token) =>
    _synonymLookup[token] ??
    _synonymLookup[_weOf(token)] ??
    [for (final t in _declitic(token)) ...?_synonymLookup[t]];

/// «نشوف» is «أشوف» said by two people: the tables hold a verb once, as «I»
/// (`weOf` on the web).
String _weOf(String token) =>
    token.startsWith('ن') ? 'ا${token.substring(1)}' : token;

List<String> _declitic(String token) {
  final out = <String>[];
  void add(String t) {
    if (t.length > 1 && !out.contains(t) && t != token) out.add(t);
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
  ]) {
    if (token.startsWith(p) && token.length > p.length + 1) {
      add(token.substring(p.length));
    }
  }
  for (final p in const ['و', 'ب', 'ل', 'ك', 'ف']) {
    if (token.startsWith(p) && token.length > 3) {
      final rest = token.substring(1);
      add(rest);
      if (rest.startsWith('ال') && rest.length > 3) add(rest.substring(2));
    }
  }
  return out;
}

int _editDistance(String a, String b, int max) {
  if ((a.length - b.length).abs() > max) return max + 1;
  var prev = List<int>.generate(b.length + 1, (i) => i);
  for (var i = 1; i <= a.length; i++) {
    final cur = <int>[i];
    var best = i;
    for (var j = 1; j <= b.length; j++) {
      final v = math.min(
        math.min(prev[j] + 1, cur[j - 1] + 1),
        prev[j - 1] + (a.codeUnitAt(i - 1) == b.codeUnitAt(j - 1) ? 0 : 1),
      );
      cur.add(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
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
    for (final doc in docs) {
      if (doc.kind == 'area') areaTerms.addAll(tokenize(doc.title));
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

  /// The words of the area documents' titles (`index.areaTerms`).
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
/// swapped, not a final vowel letter nor a verb prefix (`isGuess` on the web).
bool _isGuess(String typed, String key) {
  if (typed.length != key.length || typed == key) return false;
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
  return true;
}

/// «مطعن» read as «مطعم»: a token the index cannot place at all, one letter
/// from a word the synonym table knows (`misspeltKey` on the web).
String _misspeltKey(String token, SearchIndex index) {
  if (token.length < 4 ||
      index._postings.containsKey(token) ||
      _synonymsOf(token).isNotEmpty) {
    return token;
  }
  if (_declitic(token).any(index._postings.containsKey)) return token;
  if (index._terms.any((t) => t.startsWith(token))) return token;
  for (final key in _synonymLookup.keys) {
    if (key.length >= 4 && _editDistance(token, key, 1) <= 1) return key;
  }
  return token;
}

final Set<String> _goingOut = {for (final w in kGoingOut) normalise(w)};
final Set<String> _nearSet = {for (final w in kNearWords) normalise(w)};
final Set<String> _whenSet = {for (final w in kWhenWords) normalise(w)};
final Set<String> _companySet = {for (final w in kCompanyWords) normalise(w)};
final RegExp _dontKnow = RegExp(r'^ا(دري|عرف)$');

/// A question's tokens with the «ما» of «ما أدري» taken off (`queryTokens`).
List<String> _queryTokens(String query) {
  final raw = tokenize(query);
  return [
    for (var i = 0; i < raw.length; i++)
      if (!(_negators.contains(raw[i]) &&
          i + 1 < raw.length &&
          _dontKnow.hasMatch(raw[i + 1])))
        raw[i],
  ];
}

final RegExp _underParticle = RegExp(
  '^(?:[بوف]ال|لل|[عه]ال|و(?=.{3})|ب(?=.{4}))',
);

/// The word under one glued particle (`under` on the web).
String _under(String t) => t.replaceFirst(_underParticle, '');

bool _isWhen(String t) => _whenSet.contains(t) || _whenSet.contains(_under(t));
bool _isCompany(String t) =>
    _companySet.contains(t) || _companySet.contains(_under(t));

/// A token the query drops beside a real word (`isFiller` on the web).
bool _isFiller(String t) =>
    _filler.contains(t) || _filler.contains(_weOf(t)) || _isCompany(t);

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
  final raw = _queryTokens(query);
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
final Set<String> _nice = {'حلو', 'زين'}.map(normalise).toSet();

bool isTopicless(String query) {
  final raw = _queryTokens(query);
  return raw.isNotEmpty &&
      // «أبي مكان حلو» (isTopicless on the web).
      List.generate(raw.length, (i) => i).every(
        (i) =>
            _isFiller(raw[i]) ||
            _isWhen(raw[i]) ||
            (_nice.contains(raw[i]) && i > 0 && _goingOut.contains(raw[i - 1])),
      ) &&
      raw.any((t) => _goingOut.contains(t) || _isCompany(t)) &&
      !raw.any(_nearSet.contains);
}

final RegExp _gluedAl = RegExp('^[بوفك]ال');

/// The part of Kuwait a question names that this catalogue has nothing in —
/// «الجهراء», «بسلوى», «صباح السالم» — as the visitor wrote it, without the
/// particle glued to its front; or null (`elsewhereNamed` on the web). The
/// search answers such a question with nothing; this is what lets سالم say
/// why, instead of «ما لقيت شي… جرّب اسم منطقة» to a governorate's name.
String? elsewhereNamed(String query, SearchIndex index) {
  bool elsewhere(String t) =>
      kElsewhereInKuwait.contains(t) && !index._postings.containsKey(t);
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
  for (var i = 0; i + 1 < units.length; i++) {
    final a = tokenize(units[i]);
    final b = tokenize(units[i + 1]);
    if (a.isEmpty || b.isEmpty) continue;
    // Adjacent, and only as the query is read: «صباح السالم».
    if (_phrasePairs.any((p) => p[0] == a.last && p[1] == b.first)) {
      return '${units[i]} ${units[i + 1]}';
    }
  }
  return null;
}

/// Filler out, «حار» rewritten, negations turned into an opposite and a set
/// of documents to push down, glued words split. Null when the question names
/// a place the catalogue has nothing in.
({List<String> raw, List<String> typed, Set<int> guess, Set<int> pushedDown})?
_readQuery(String query, SearchIndex index) {
  var raw = [
    for (final t in _queryTokens(query))
      for (final u in _splitGlued(_undouble(t, index), index))
        if (!_isWhen(u))
          (u.length > 1 &&
                      (u[0] == 'و' || u[0] == 'ف') &&
                      _negators.contains(u.substring(1))) ||
                  u == 'الا'
              ? 'مو'
              : u,
  ];
  final meaningful = [
    for (var i = 0; i < raw.length; i++)
      if (!_isFiller(raw[i]) ||
          (_want.contains(raw[i]) && i > 0 && _negators.contains(raw[i - 1])))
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
    while (j < raw.length && _want.contains(raw[j])) {
      j++;
    }
    if (j >= raw.length) break;
    final unwanted = raw[j];
    for (final v in _variantsOf(unwanted)) {
      for (final c in _candidates(v, index)) {
        if (c.boost < 0.95) continue;
        for (final p in index._postings[c.term] ?? const <_Posting>[]) {
          pushedDown.add(p.docIndex);
        }
      }
    }
    kept.addAll(_antonyms[unwanted] ?? const <String>[]);
    i = j;
  }
  // The word as typed is kept beside its reading: it is what the answer
  // quotes and what a hit's `tokens` name.
  final typed = kept;
  raw = [for (final t in kept) _misspeltKey(t, index)];
  final guess = {
    for (var i = 0; i < raw.length; i++)
      if (_isGuess(typed[i], raw[i])) i,
  };

  bool elsewhere(String t) =>
      kElsewhereInKuwait.contains(t) && !index._postings.containsKey(t);
  if (raw.any((t) => [t, ..._declitic(t)].any(elsewhere))) return null;
  for (final pair in _phrasePairs) {
    for (var i = 0; i + 1 < raw.length; i++) {
      if (raw[i] == pair[0] && raw[i + 1] == pair[1]) return null;
    }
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
              ownName(p.docIndex, c.term)) {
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
