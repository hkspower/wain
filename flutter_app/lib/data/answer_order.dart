/// Port of `src/lib/answer-order.ts` — which place شوق names first, one
/// ordering for the search screen and سالم's chat. The web file carries the
/// reasons; the order is: the search's score, then the Kuwaiti summer by day
/// (open-air 0.6, half-covered 0.9, unless the question chose the outdoors or
/// the evening) — or, when the question asks to be inside («داخلي», «مكيّف»),
/// open-air 0.3 and half-covered 0.7 in any month instead — then the hour
/// asked for («فطور», «وين أتغدى», «عشا»: 0.6 for a place whose best time is
/// another part of the day), then «رخيص» (0.5 above the cheapest band), then
/// the Google
/// figures within a band of near-equal matches (`reorderByReviews`). A
/// question with no topic gets the hour's default pick.
///
/// Replayed against the web's own answers in `test/search_parity_test.dart`
/// (the `answers` block of `search_parity.json`).
library;

import '../share/hangout.dart' show kuwaitHour, kuwaitMonth;
import 'answer_data.g.dart' as w;
import 'answer_wants.dart';
import 'models.dart';
import 'search.dart';
import 'search_data.g.dart' show kGoogleFigures, kNearWords, kNegators;
import 'social_act.dart';
import 'social_reader.dart' show addressed, readSocial;
import 'voice_lines.dart'
    show
        ElsewhereSpecial,
        NearSpecial,
        SocialSpecial,
        Special,
        isKuwaitNight,
        isMorningPlace,
        isSummerMonth;

export 'answer_wants.dart' show CafesWanted, FactWanted, TrendsWanted, Wants;

/// Kuwait's month (0-based) and hour.
typedef AnswerClock = ({int month, int hour});

AnswerClock kuwaitClock([DateTime? now]) =>
    (month: kuwaitMonth(now), hour: kuwaitHour(now));

const double kSummerOutdoor = 0.6;
const double kSummerMixed = 0.9;
const double kNotCheap = 0.5;
const double kInsideOutdoor = 0.3;
const double kInsideMixed = 0.7;

Set<String> _fold(List<String> words) => {for (final w in words) normalise(w)};

/// The part of the day a question names, by a meal or by the hour
/// (`ASKS_PART` on the web, named the same).
enum DayPart { morning, midday, evening }

/// Whether a best time names a part of the day (`PART_OF_BEST` on the web).
bool _bestNames(DayPart part, String bestTimeAr) =>
    w.partOfBest[part.name]!.hasMatch(bestTimeAr);

/// How much a place whose best time names ANOTHER part keeps of its score.
const double kOtherPart = 0.6;

typedef Asks = ({bool outside, bool cheap, bool inside, DayPart? part});
final Set<String> _negators = _fold(kNegators);
final Set<String> _nearWords = _fold(kNearWords);
final RegExp _clitic = RegExp('^(عال|بال|وال|لل|[وبلفع])');

List<String> _readings(String t) {
  final out = [t];
  final bare = t.replaceFirst(_clitic, '');
  if (bare != t && bare.length > 1) {
    out.add(
      bare.startsWith('ال') && bare.length > 3 ? bare.substring(2) : bare,
    );
  }
  return out;
}

/// What the question asks of the answer, beyond what it matches.
Asks readAsks(String query) {
  final raw = tokenize(query);
  bool has(Set<String> set) {
    for (var i = 0; i < raw.length; i++) {
      final t = raw[i];
      if (!_readings(t).any(set.contains)) continue;
      if (_countrySide.hasMatch(t) &&
          i + 1 < raw.length &&
          w.country.contains(raw[i + 1])) {
        continue;
      }
      return true;
    }
    return false;
  }

  var notDear = false;
  for (var i = 0; i < raw.length; i++) {
    if (w.dear.contains(raw[i]) && raw.take(i).any(_negators.contains)) {
      notDear = true;
    }
  }
  // One part, or none: «فطور وعشا» names no single hour to hold places to.
  final parts = [
    for (final (part, set) in w.asksPart)
      if (has(set)) DayPart.values.byName(part),
  ];
  return (
    outside: has(w.asksOutside),
    cheap: has(w.asksCheap) || notDear,
    inside: has(w.asksInside),
    part: parts.length == 1 ? parts.first : null,
  );
}

/// Is a place's best time another part of the day than the one asked for? One
/// that names no part, or names this one too, is left alone.
bool _offHour(Place p, DayPart part) =>
    !_bestNames(part, p.bestTimeAr) &&
    DayPart.values.any((k) => _bestNames(k, p.bestTimeAr));

/// The multiplier the season, the price and the hour asked for put on one
/// place's score.
double answerFactor(Place p, Asks asks, AnswerClock clock) {
  var f = 1.0;
  final part = asks.part;
  if (part != null && p.bestTimeAr.isNotEmpty) {
    if (_offHour(p, part)) f *= kOtherPart;
  } else if (part == null &&
      p.bestTimeAr.isNotEmpty &&
      isKuwaitNight(clock.hour) &&
      isMorningPlace(p)) {
    // No hour asked for, so the hour it IS: a market that packs up by noon is
    // not an answer at eight in the evening (8 October).
    f *= kOtherPart;
  }
  // «وين أتمشى الصبح بدري» in July: the hour asked for is the place's own best.
  final early =
      part == DayPart.morning && _bestNames(DayPart.morning, p.bestTimeAr);
  if (asks.inside) {
    // Said, not inferred: no season and no `summerOk` changes it.
    if (p.setting == 'outdoor') {
      f *= kInsideOutdoor;
    } else if (p.setting == 'mixed') {
      f *= kInsideMixed;
    }
  } else if (isSummerMonth(clock.month) &&
      !isKuwaitNight(clock.hour) &&
      !asks.outside &&
      !early &&
      p.summerOk != true) {
    if (p.setting == 'outdoor') {
      f *= kSummerOutdoor;
    } else if (p.setting == 'mixed') {
      f *= kSummerMixed;
    }
  }
  if (asks.cheap && p.priceLevel > 1) f *= kNotCheap;
  return f;
}

// ── reviews (`place-reviews.ts`) ───────────────────────────────────────────

const double _prior = 4.4;
const double _priorWeight = 250;
const double _band = 0.85;
const double _minGain = 0.1;

double? reviewScore(String slug) {
  final f = kGoogleFigures[slug];
  if (f == null || f.$2 == null) return null;
  final n = f.$2! * (f.$3 ? 1 : 0.5);
  return (_priorWeight * _prior + n * f.$1) / (_priorWeight + n);
}

List<T> reorderByReviews<T>(
  List<T> hits,
  double Function(T) score,
  String Function(T) slugOf,
) {
  final out = <T>[];
  for (var i = 0; i < hits.length;) {
    final lead = score(hits[i]);
    var j = i + 1;
    while (j < hits.length && score(hits[j]) >= _band * lead) {
      j++;
    }
    final band = <(T, double?)>[];
    for (final h in hits.sublist(i, j)) {
      final r = reviewScore(slugOf(h));
      var at = band.length;
      if (r != null) {
        while (at > 0) {
          final ahead = band[at - 1].$2;
          if (ahead == null || r - ahead < _minGain) break;
          at--;
        }
      }
      band.insert(at, (h, r));
    }
    out.addAll(band.map((x) => x.$1));
    i = j;
  }
  return out;
}

// ── the default pick ───────────────────────────────────────────────────────

class _Slot {
  final bool Function(AnswerClock) when;
  final List<String> tags;
  final bool indoorOnly;
  final bool outdoorOnly;
  const _Slot(
    this.when,
    this.tags, {
    this.indoorOnly = false,
    this.outdoorOnly = false,
  });
}

final List<_Slot> _slots = [
  _Slot((c) => isSummerMonth(c.month) && !isKuwaitNight(c.hour), const [
    'مكيّف',
    'مطاعم',
  ], indoorOnly: true),
  _Slot((c) => c.hour >= 17 || c.hour < 5, const ['سهرة', 'بحر']),
  _Slot((c) => c.hour < 11, const ['مشي'], outdoorOnly: true),
  _Slot((_) => true, const ['بحر', 'ممشى']),
];

final List<({int from, int to, RegExp words})> _parts = [
  (from: 5, to: 12, words: RegExp('(الصبح|بدري)')),
  (from: 12, to: 17, words: RegExp('(العصر|الظهر|الغدا)')),
  (from: 17, to: 29, words: RegExp('(المغرب|الغروب|الليل|ليالي|العشا)')),
];

bool _fitsHour(String bestTimeAr, int hour) {
  final h = hour < 5 ? hour + 24 : hour;
  for (final x in _parts) {
    if (h >= x.from && h < x.to) return x.words.hasMatch(bestTimeAr);
  }
  return false;
}

/// A pick for a question with no topic, by the hour and the season.
List<Place> defaultPicks(
  List<Place> places,
  AnswerClock clock, {
  int limit = 8,
  bool outdoors = false,
}) {
  final slot = _slots.firstWhere((s) => s.when(clock));
  final scored = <({Place p, int i, int n, int fits})>[];
  for (var i = 0; i < places.length; i++) {
    final p = places[i];
    final n = slot.tags.where(p.tagsAr.contains).length;
    if (n == 0) continue;
    if (slot.indoorOnly && p.setting != 'indoor') continue;
    if ((outdoors || slot.outdoorOnly) && p.setting == 'indoor') continue;
    scored.add((
      p: p,
      i: i,
      n: n,
      fits: _fitsHour(p.bestTimeAr, clock.hour) ? 1 : 0,
    ));
  }
  scored.sort((a, b) {
    if (b.n != a.n) return b.n - a.n;
    if (b.fits != a.fits) return b.fits - a.fits;
    final r = (b.p.rating ?? 0).compareTo(a.p.rating ?? 0);
    if (r != 0) return r;
    return a.i - b.i;
  });
  return [for (final x in scored.take(limit)) x.p];
}

String _slugOf(SearchHit h) => h.doc.id.replaceFirst('place:', '');

/// The question as the search should be given it (`readQuestion` on the
/// web): a greeting in front of it taken off ([opener], answered first), and
/// a message that is all greeting, thanks or «مين أنت» marked [social], with
/// nothing left to search. The caller searches [query], not what was typed.
/// [said] is a thanks taken off it, for when the rest finds nothing.
({String query, SocialSpecial? social, SocialAct? opener, SocialAct? said})
readQuestion(String typed) {
  final read = readSocial(typed);
  final social = read.social;
  if (social != null) {
    return (
      query: '',
      social: SocialSpecial(social.act, social.opener),
      opener: null,
      said: null,
    );
  }
  return (query: read.rest, social: null, opener: read.opener, said: read.said);
}

final RegExp _nonWordChars = RegExp(r'[^\p{L}\p{N}]', unicode: true);
final RegExp _countrySide = RegExp(r'^(داخل|برا|بره)$');
final RegExp _space = RegExp(r'\s+');

/// A number is not a thing to lack; counts and ages said in words never reach
/// the search (`COUNT` on the web).
final RegExp _count = RegExp(r'^\p{N}+$', unicode: true);
final RegExp _withWord = RegExp(r'^(مع|ويا)$');
final RegExp _andWant = RegExp(r'^و(?:ابي|نبي|ودي|ابغي|بغيت)$');
final RegExp _joiningWa = RegExp(r'^و(?=\S{4})');
const Set<String> _malls = {'coffee', 'restaurants', 'fastfood'};

final RegExp _compared = RegExp(
  r'(^|\s)(ارخص|اغلي|احسن|افضل|اكبر|اصغر|ابعد|اقرب|احلي|اهدي|اجمل|ازين|غير)\s+(من|عن)\s',
);

/// The kind of place a word names, through its synonyms; «كويت» names none.
String? _kindOf(String w, SearchIndex index) {
  for (final r in [w, ...declitic(w)]) {
    for (final v in variantsOf(r)) {
      final c = v == 'كويت' ? null : index.categoryTerms[v];
      if (c != null) return c;
    }
  }
  return null;
}

/// The words of the question the place named did not answer, as the visitor
/// typed them where that can be told (`missedWords` on the web).
List<String> _missedWords(
  String query,
  SearchIndex index,
  List<SearchHit> ordered,
  bool named,
) {
  final top = ordered.firstOrNull;
  if (top == null) return const [];
  final words = readWords(query, index);
  final sure = top.tokens.toSet();
  // As typed: tokenize() drops «مع» and «أو» as stop words.
  final raw = [
    for (final u in query.split(_space))
      normalise(u).replaceAll(_nonWordChars, ''),
  ];
  final company = <String>{
    for (var i = 1; i < raw.length; i++)
      if (_withWord.hasMatch(raw[i - 1])) ...[raw[i], ...tokenize(raw[i])],
  };
  final either = raw.any(w.either.contains);
  bool asked(String word) => [word, ...declitic(word)].any(
    (r) =>
        w.asksInside.contains(r) ||
        w.asksCheap.contains(r) ||
        w.dear.contains(r) ||
        w.hours.contains(r) ||
        r == 'عصر',
  );
  final units = [
    for (final u in query.split(_space))
      if (u.replaceAll(_nonWordChars, '').isNotEmpty)
        u.replaceAll(_nonWordChars, ''),
  ];
  // «تو صحيت وأبي ريوق»: what stands before «وأبي» is why, and nothing to lack.
  final why = units.lastIndexWhere((u) => _andWant.hasMatch(normalise(u)));
  // Only what was typed is said back: a rewrite's words are not.
  int typedAt(String word) => units.indexWhere((u) {
    final t = tokenize(u).firstOrNull;
    return t != null && [t, ...declitic(t)].contains(word);
  });
  final lacked = {
    for (final word in words)
      if (!sure.contains(word) &&
          !asked(word) &&
          !_count.hasMatch(word) &&
          !company.contains(word) &&
          // Asked for by name: only a word naming another kind of place. A
          // mall named holds cafés and restaurants (the web's note).
          (!named ||
              ![null, top.doc.category].contains(_kindOf(word, index)) &&
                  !(top.doc.category == 'shopping' &&
                      _malls.contains(_kindOf(word, index)))) &&
          (!either || !ordered.any((h) => h.tokens.contains(word))) &&
          // A kind of place the guide has is not something it lacks.
          (named || _kindOf(word, index) == null))
        typedAt(word),
  }.where((i) => i > why).toList()..sort();
  // Said back as one thing when it was typed as one («درايف ثرو»), and without
  // the «و» that joined it on.
  final runs = <List<int>>[];
  for (final i in lacked) {
    if (runs.isNotEmpty && runs.last.last == i - 1) {
      runs.last.add(i);
    } else {
      runs.add([i]);
    }
  }
  return [
    for (final run in runs)
      [for (final i in run) units[i]]
          .join(' ')
          .replaceFirst(_joiningWa, run.first > 0 ? '' : 'و'),
  ];
}

/// What [answerOrder] gives back. [fallback] when the question had no topic —
/// or was a greeting, or «قريب مني» — and these are the hour's default picks.
/// [special], [opener] and [missed] are what was read beside the order, and
/// [wants] what is asked beyond a place (answer_wants.dart).
typedef Answer = ({
  List<SearchHit> hits,
  bool fallback,
  Special? special,
  SocialAct? opener,
  List<String>? missed,
  Wants? wants,
});

Answer _answer(
  List<SearchHit> hits, {
  bool fallback = false,
  Special? special,
  SocialAct? opener,
  List<String>? missed,
  Wants? wants,
}) => (
  hits: hits,
  fallback: fallback,
  special: special,
  opener: opener,
  missed: missed,
  wants: wants,
);

final RegExp _byKind = RegExp(r'^(?:specialty|roastery|matcha)$');

/// The search's hits in the order the answer gives them; only place hits
/// move, among the slots places already hold. [query] may be the typed
/// message; the hits must have been searched for the question WITHOUT the
/// greeting — see [readQuestion].
Answer answerOrder(
  String query,
  List<SearchHit> hits,
  SearchIndex index,
  List<Place> places, [
  AnswerClock? clock,
]) {
  final out = _orderAnswer(query, hits, index, places, clock ?? kuwaitClock());
  final q = readQuestion(query).query;
  if (q.isEmpty || out.wants != null) return out;
  Answer wanting(Wants wants) => _answer(
    out.hits,
    fallback: out.fallback,
    special: out.special,
    opener: out.opener,
    missed: out.missed,
    wants: wants,
  );
  // What is asked beyond a place, handed on beside today's answer: which café
  // and what is on are read off the words alone.
  final trend = trendAsked(q);
  if (trend != null) return wanting(trend);
  final tokens = queryTokens(q, index);
  final kinds = {for (final t in tokens) ?_kindOf(t, index)};
  final tags = cafeTags(tokens);
  // «قهوة وبحر» is a café by the sea; «مطعم وقهوة» is not only a café.
  if (kinds.every((k) => k == 'coffee' || k == 'outdoors') &&
      (kinds.contains('coffee') || tags.any(_byKind.hasMatch))) {
    final said = {
      for (final t in tokens) ...[t, ...declitic(t)],
    };
    final special = out.special;
    final area = special is ElsewhereSpecial
        ? special.name
        : index.docs
              .where(
                (d) => d.area != null && tokenize(d.area!).every(said.contains),
              )
              .firstOrNull
              ?.area;
    final top = out.hits.where((h) => h.doc.kind == 'place').firstOrNull;
    return wanting(
      CafesWanted(tags, area: area, slug: _isAbout(top, tokens, index)),
    );
  }
  return out;
}

/// The place a hit was found by NAME for: all of its title is said, or a word
/// of its name that at most one other place shares — as typed or misspelt,
/// never through a synonym (`isAbout` on the web).
String? _isAbout(SearchHit? h, List<String> words, SearchIndex index) {
  if (h == null) return null;
  List<String> nameOf(SearchDoc d) =>
      tokenize('${d.title} ${d.keywords.firstOrNull ?? ''}');
  // Not its kind: «cafe in salmiya» is about no café in particular.
  bool own(String m) =>
      _kindOf(m, index) == null &&
      index.docs
              .where((d) => d.kind == 'place' && nameOf(d).contains(m))
              .length <=
          2;
  final said = {
    for (final x in words) ...[x, ...declitic(x)],
  };
  final meant = {
    for (final x in said)
      for (final v in variantsOf(x))
        if (!said.contains(v)) v,
  };
  final mine = nameOf(h.doc);
  return tokenize(h.doc.title).every(h.matched.contains) ||
          h.matched.any((m) => mine.contains(m) && own(m) && !meant.contains(m))
      ? _slugOf(h)
      : null;
}

/// Is this place asked for by its name: all of it said, in either language or
/// as it is spoken («سوق شرج»), or a word that is no other place's, no area and
/// no kind of place (`byName` on the web).
bool _byName(SearchHit h, List<String> words, SearchIndex index) {
  final typed = {
    for (final x in words) ...[x, ...declitic(x)],
  };
  final names = [
    tokenize(h.doc.title),
    tokenize(h.doc.keywords.firstOrNull ?? ''),
  ];
  bool own(String m) =>
      !index.areaTerms.contains(m) &&
      _kindOf(m, index) == null &&
      index.docs
              .where(
                (d) =>
                    d.kind == 'place' &&
                    tokenize('${d.title} ${d.keywords.firstOrNull ?? ''}')
                        .contains(m),
              )
              .length ==
          1;
  return names.any((n) => n.isNotEmpty && n.every(typed.contains)) ||
      names.first.every(h.matched.contains) ||
      names.expand((n) => n).any((m) => typed.contains(m) && own(m));
}

/// How few places have a thing for it to be what the question is for, and what
/// a place without it keeps of its score.
const int _few = 5;
const double _notRare = 0.3;
final RegExp _placed = RegExp('^(?:بال|عال|بل|عل)');
final RegExp _foodKind = RegExp(r'^(?:coffee|restaurants|fastfood)$');
final RegExp _nearThing = RegExp(r'^(?:قريب|قريبه|near)$');
final RegExp _askedFor = RegExp(r'^(?:ابي|نبي|ابغي|ودي|ادور|محتاج|فيه)$');

typedef _Scored = ({SearchHit h, int named, double s});

/// JavaScript's `Array#sort` is stable; Dart's is not.
void _sortStable(List<_Scored> list, int Function(_Scored, _Scored) cmp) {
  final d = [for (var i = 0; i < list.length; i++) (i, list[i])];
  d.sort((x, y) {
    final r = cmp(x.$2, y.$2);
    return r != 0 ? r : x.$1.compareTo(y.$1);
  });
  for (var i = 0; i < list.length; i++) {
    list[i] = d[i].$2;
  }
}

Answer _orderAnswer(
  String query,
  List<SearchHit> hits,
  SearchIndex index,
  List<Place> places,
  AnswerClock c,
) {
  // Whether the picks are to be out of doors: «أبي أقعد برا».
  var outdoors = false;
  final docs = {for (final d in index.docs) d.id: d};
  // A place there is nothing left to visit is not offered. Asked for by its
  // name it is the answer, which then says it has closed (the web's note).
  final gone = {
    for (final p in places)
      if (p.closed != null) p.slug,
  };
  bool shut(SearchHit h) => gone.contains(_slugOf(h));
  final open = [
    for (final p in places)
      if (p.closed == null) p,
  ];
  List<SearchHit> picksAsHits([List<Place>? from, int? hour]) {
    final picks = defaultPicks(from ?? open, (
      month: c.month,
      hour: hour ?? c.hour,
    ), outdoors: outdoors);
    return [
      for (var i = 0; i < picks.length; i++)
        if (docs['place:${picks[i].slug}'] case final doc?)
          SearchHit(doc, 1 - i / 100, const []),
    ];
  }

  final read = readQuestion(query);
  final social = read.social;
  if (social != null) {
    // Thanks, a goodbye, a «no»: nothing asked, nothing shown. A hello, «how
    // are you», «who are you»: the picks, under the word back.
    const quiet = {
      SocialAct.thanks,
      SocialAct.afia,
      SocialAct.bye,
      SocialAct.no,
      SocialAct.care,
    };
    return _answer(
      quiet.contains(social.act) ? const [] : picksAsHits(),
      fallback: true,
      special: social,
    );
  }
  final q = read.query;
  final opener = read.opener;
  Answer thePicks(List<SearchHit> picks) =>
      _answer(picks, fallback: true, opener: opener);
  if (isTopicless(q)) return thePicks(picksAsHits());
  // «وين نروح الليلة», «العصر وين أروح»: a wish to go out at an hour is the
  // pick for that hour (the web's note).
  final said1 = queryTokens(q, index);
  final at = w.outingAt
      .where((o) => said1.any((t) => _readings(t).any(o.$2.contains)))
      .firstOrNull;
  // «أبي أقعد برا بالليل» is one too, out of doors: searched, a tower that is
  // lit, and shut, led again. At noon in July it is this evening's.
  final air = said1.any(w.openAir.contains) && !said1.any(_negators.contains);
  if (at != null || air) {
    bool isHour(String t) =>
        _readings(t).any((r) => w.outingAt.any((o) => o.$2.contains(r)));
    final rest = [
      for (final t in said1)
        w.nightOut.contains(t)
            ? 'نطلع'
            : w.openAir.contains(t) || isHour(t)
            ? ''
            : t,
    ].join(' ');
    if (isTopicless(rest) || (air && rest.trim().isEmpty)) {
      outdoors = air;
      final now = picksAsHits(null, at?.$1);
      return thePicks(now.isEmpty ? picksAsHits(null, 20) : now);
    }
  }
  if (isNearOnly(q)) {
    return _answer(
      picksAsHits(),
      fallback: true,
      special: const NearSpecial(),
      opener: opener,
    );
  }
  // A fact about a place: with the place said, the answer is the place; with
  // nothing else said, it is asked of no place in particular; with anything
  // else, the question is read as it was (the web's note).
  final fact = factAsked(q);
  if (fact != null) {
    final about = readWords(fact.rest, index);
    if (about.isNotEmpty) {
      final said = _orderAnswer(
        fact.rest,
        search(fact.rest, index, limit: 40),
        index,
        places,
        c,
      );
      final top = said.hits.where((h) => h.doc.kind == 'place').firstOrNull;
      final slug = _isAbout(top, about, index);
      if (slug != null &&
          about.every(
            (x) =>
                top!.tokens.contains(x) || (top.guessed?.contains(x) ?? false),
          )) {
        return _answer(
          said.hits,
          fallback: said.fallback,
          special: said.special,
          opener: opener ?? said.opener,
          missed: said.missed,
          wants: FactWanted(fact.what, slug),
        );
      }
    } else if (fact.sure && !isTopicless(fact.rest) && !isNearOnly(fact.rest)) {
      return _answer(const [], opener: opener, wants: FactWanted(fact.what));
    }
  }
  if (gone.isNotEmpty) {
    final left = [
      for (final h in hits)
        if (!shut(h) || _byName(h, said1, index)) h,
    ];
    // «حيوانات» is about the zoo and nothing else, and the zoo is shut: that is
    // the answer to it. Its area alone asks for no place in particular.
    bool isIt(SearchHit h) {
      final area = tokenize(h.doc.area ?? '');
      return !shut(h) || h.matched.any((m) => !area.contains(m));
    }

    hits = left.any((h) => h.doc.kind == 'place')
        ? left
        : hits.where(isIt).toList();
  }
  // An area with nothing left in it is one we have nothing in, unless what was
  // in it is asked for («المدينة الترفيهية بالدوحة»).
  final emptied = {
    if (!hits.any(shut))
      for (final slug in gone)
        for (final t in tokenize(docs['place:$slug']?.area ?? ''))
          if (!index.saidBy(
            t,
            (d) => !gone.contains(d.id.replaceFirst('place:', '')),
          ))
            t,
  };
  final name = elsewhereNamed(q, index, emptied);
  if (name != null) {
    return _answer(const [], special: ElsewhereSpecial(name), opener: opener);
  }

  final asks = readAsks(q);
  final bySlug = {for (final p in places) p.slug: p};
  final words = readWords(q, index);
  final said = {
    for (final x in words) ...[x, ...declitic(x)],
  };
  final saidOrSyn = {for (final x in said) ...variantsOf(x)};
  // A price or indoor ask is covered only by a place that answers the topic
  // too; the hour is not covered at all (the web's U14). Nor is a number beside
  // a word.
  final typed = tokenize(q).toSet();
  bool isW(String word, bool Function(String) test) =>
      [word, ...declitic(word)].any(test);
  final counted = [
    for (final x in words)
      if (!isW(x, w.hours.contains)) x,
  ];
  final topic = [
    for (final x in counted)
      if (!isW(
            x,
            (r) =>
                w.asksCheap.contains(r) ||
                w.dear.contains(r) ||
                (typed.contains(x) && w.asksInside.contains(r)),
          ) &&
          !(_count.hasMatch(x) && counted.length > 1))
        x,
  ];

  // «أرخص من الأفنيوز» asks for somewhere else: a name after it goes last.
  final compared = _compared.hasMatch('${normalise(q)} ');
  // How many words of the question a place's own name takes (`namedBy`).
  int namedBy(SearchHit h) {
    // Nobody says the «الشيخ» of «جسر جابر».
    final title = [
      for (final t in tokenize(h.doc.title))
        if (t != 'شيخ') t,
    ];
    final latin = tokenize(h.doc.keywords.firstOrNull ?? '');
    if (title.isNotEmpty &&
        title.every(saidOrSyn.contains) &&
        title.any(said.contains)) {
      return title.length;
    }
    if (latin.isNotEmpty && latin.every(said.contains)) return latin.length;
    // «السدو»: all that is asked, and one place's name.
    if (words.length == 1 && _kindOf(words[0], index) == null) {
      final own = [words[0], ...declitic(words[0])]
          .where((r) => title.contains(r) && !index.areaTerms.contains(r))
          .firstOrNull;
      if (own != null &&
          index.docs
                  .where(
                    (d) => d.kind == 'place' && tokenize(d.title).contains(own),
                  )
                  .length ==
              1) {
        return 1;
      }
    }
    // «متحف الكويت» is المتحف الوطني الكويتي.
    if (words.length > 1 &&
        words.every(
          (x) => [x, ...declitic(x)].any(
            (r) => title.any((t) => t == r || (r.length > 3 && t == '$rي')),
          ),
        )) {
      return words.length;
    }
    return 0;
  }

  // When no place of the kind asked for fits the hour asked for, the hour
  // cannot choose among them (the web's U15).
  final head = words.map((x) => _kindOf(x, index)).nonNulls.firstOrNull;
  final ofKind = [
    for (final p in open)
      if (head != null && docs['place:${p.slug}']?.category == head) p,
  ];
  final part = asks.part;
  final spare =
      part != null &&
          ofKind.isNotEmpty &&
          !ofKind.any((p) => _bestNames(part, p.bestTimeAr))
      ? head
      : null;

  // …but a meal is a thing as well as an hour: «فطور» is had in the Avenues of a
  // morning, so a street that is for the night goes behind.
  final meals = part == null
      ? const <String>{}
      : w.asksPart.firstWhere((x) => x.$1 == part.name).$2;
  final first = words.where((x) => _kindOf(x, index) != null).firstOrNull;
  final served =
      first != null &&
      isW(first, meals.contains) &&
      places.any(
        (p) =>
            !_offHour(p, part!) &&
            p.tagsAr.any((t) => meals.contains(normalise(t))),
      );
  final anyHour = served ? null : spare;

  // A thing only a few places have is not a word beside others: when some place
  // answers every topic word, the ones without the rare thing go behind it.
  final placeHits = [
    for (final h in hits)
      if (h.doc.kind == 'place') h,
  ];
  int holders(String x) => placeHits.where((h) => h.tokens.contains(x)).length;
  final full = placeHits.any((h) => topic.every(h.tokens.contains));
  final rare = full && topic.length > 1
      ? topic.where((x) => holders(x) <= _few).toList()
      : const <String>[];
  // «مشاوي على البحر»: what to eat, and where; a place with only the where is
  // no answer. «جلسة على البحر» is the sea all the same.
  final text = plain(q);
  bool where(String x) =>
      _placed.hasMatch(x) ||
      RegExp(' (?:علي|في|by|on|at)(?: the)? (?:ال)?$x ').hasMatch(text);
  final dish = topic.any(where)
      ? [
          for (final x in topic)
            if (!where(x) &&
                (_foodKind.hasMatch(_kindOf(x, index) ?? '') ||
                    (holders(x) > 0 && holders(x) <= _few)))
              x,
        ]
      : const <String>[];
  // Whether a word says what a place IS — its kind, its name, its area or a
  // tag — and is not a stray word of its text.
  bool isFor(SearchHit h, String x) {
    if (_kindOf(x, index) == h.doc.category) return true;
    final own = tokenize(
      [
        h.doc.title,
        h.doc.area ?? '',
        h.doc.keywords.firstOrNull ?? '',
        ...?bySlug[_slugOf(h)]?.tagsAr,
      ].join(' '),
    ).toSet();
    return [x, ...declitic(x)].expand(variantsOf).any(own.contains);
  }

  final scored = <_Scored>[
    for (final h in placeHits)
      () {
        final p = bySlug[_slugOf(h)];
        final nb = namedBy(h);
        final named = compared ? -nb.sign : nb;
        final loose = anyHour != null && h.doc.category == anyHour;
        final factor = p != null && named <= 0
            ? answerFactor(
                p,
                loose
                    ? (
                        outside: asks.outside,
                        cheap: asks.cheap,
                        inside: asks.inside,
                        part: null,
                      )
                    : asks,
                loose ? (month: c.month, hour: 12) : c,
              )
            : 1.0;
        final hit = [
          for (final t in h.tokens)
            if (counted.contains(t)) t,
        ];
        final onTopic =
            topic.isEmpty ||
            hit.any(
              dish.isNotEmpty
                  ? (t) => dish.contains(t) && isFor(h, t)
                  : topic.contains,
            );
        final cover =
            (counted.isNotEmpty
                ? 0.4 + 0.6 * (onTopic ? hit.length / counted.length : 0)
                : 1.0) *
            (rare.every(h.tokens.contains) ? 1.0 : _notRare);
        final title = tokenize(h.doc.title);
        final share = title.isNotEmpty
            ? title.where((t) => t != 'كويت' && said.contains(t)).length /
                  title.length
            : 0.0;
        // Behind the kind asked for, when it is the hour that brought it.
        final stray = anyHour != null && !loose && named <= 0
            ? kOtherPart
            : 1.0;
        return (
          h: h,
          named: named,
          s: h.score * factor * stray * cover * (1 + 0.5 * share),
        );
      }(),
  ];
  _sortStable(scored, (a, b) {
    final n = b.named - a.named;
    return n != 0 ? n : b.s.compareTo(a.s);
  });

  // An area and a topic: the topic's places IN the area first (the web's
  // U26), read off the place's own area.
  final areaSaid = {
    for (final t in said)
      if (index.areaTerms.contains(t)) t,
  };
  bool isArea(String x) => [x, ...declitic(x)].any(areaSaid.contains);
  final besides = [
    for (final x in words)
      if (!isArea(x)) x,
  ];
  if (areaSaid.isNotEmpty && besides.isNotEmpty) {
    bool inArea(SearchHit h) =>
        h.doc.area != null && tokenize(h.doc.area!).every(areaSaid.contains);
    bool onTopic(SearchHit h) {
      // keywords[2] and [3] are the category's own names (buildDocs).
      final kw = h.doc.keywords;
      final own = [
        h.doc.title,
        h.doc.body,
        for (var i = 0; i < kw.length; i++)
          if (i != 2 && i != 3) kw[i],
      ];
      final rest = tokenize(own.join(' ')).toSet();
      return h.tokens.any((t) => !isArea(t)) &&
          h.matched.any((m) => rest.contains(m) && !areaSaid.contains(m));
    }

    final kind = besides.any((x) => _kindOf(x, index) != null);
    final any = scored.any((x) => inArea(x.h) && onTopic(x.h));
    // «أقرب سينما من حولي»: a thing a few places have, and none of them there,
    // is still the thing asked for.
    final thing = [
      for (final x in besides)
        if (holders(x) <= _few &&
            placeHits.any((h) => h.tokens.contains(x) && isFor(h, x)))
          x,
    ];
    bool near(SearchHit h) =>
        thing.isEmpty ? inArea(h) : thing.any(h.tokens.contains);
    int rank(SearchHit h) => inArea(h) && onTopic(h)
        ? 2
        : near(h) && !kind && !any
        ? 1
        : 0;
    _sortStable(scored, (a, b) {
      final n = b.named - a.named;
      return n != 0 ? n : rank(b.h) - rank(a.h);
    });
  }

  final lead = [
    for (final x in scored)
      if (x.named > 0) x,
  ];
  final rest = reorderByReviews<_Scored>(
    [
      for (final x in scored)
        if (x.named <= 0) x,
    ],
    (x) => x.s,
    (x) => _slugOf(x.h),
  );
  // A review lifts a place within its band, never over one that answers more
  // of the question, nor, words even, over one that is open to the hour asked.
  int off(_Scored x) {
    final p = bySlug[_slugOf(x.h)];
    return part != null && p != null && _offHour(p, part) ? 1 : 0;
  }

  int more(_Scored a, _Scored b) {
    final n = a.h.tokens.length - b.h.tokens.length;
    return n != 0 ? n : off(b) - off(a);
  }

  final was = {for (var i = 0; i < scored.length; i++) scored[i].h: i};
  for (var i = 1; i < rest.length; i++) {
    for (
      var j = i;
      j > 0 &&
          more(rest[j], rest[j - 1]) > 0 &&
          was[rest[j].h]! < was[rest[j - 1].h]!;
      j--
    ) {
      final t = rest[j];
      rest[j] = rest[j - 1];
      rest[j - 1] = t;
    }
  }
  // A hit that answers none of the question's words is not an answer. (The
  // web keeps a hand-built hit with no `tokens` field; every Dart hit has
  // the field.)
  bool answers(SearchHit h) =>
      words.isEmpty || h.tokens.isNotEmpty || (h.guessed?.isNotEmpty ?? false);
  final ordered = [
    for (final x in [...lead, ...rest])
      if (answers(x.h)) x.h,
  ];

  // «أبي مكان مو مول»: a negation that leaves no word to search is still a
  // wish to go out — the hour's picks, without what was ruled out.
  final raw = said1;
  // «إلا» rules out what follows, as the search reads it.
  bool rulesOut(String t) => _negators.contains(t) || t == 'الا';
  if (words.isEmpty && raw.any(rulesOut)) {
    final out = <String>{};
    for (var i = 0; i + 1 < raw.length; i++) {
      if (!rulesOut(raw[i])) continue;
      for (final h in search(raw.sublist(i + 1).join(' '), index, limit: 40)) {
        if (h.tokens.isNotEmpty) out.add(h.doc.id);
      }
    }
    final others = [
      for (final p in open)
        if (!out.contains('place:${p.slug}')) p,
    ];
    // «مو لازم بحر» on a mild afternoon rules out the whole of its slot: a
    // walk then, as in the morning, or an evening out.
    final left = [
      picksAsHits(others),
      picksAsHits(others, 9),
      picksAsHits(others, 20),
    ].where((x) => x.isNotEmpty).firstOrNull;
    if (out.isNotEmpty && left != null) return thePicks(left);
  }

  // «راتبي خلص وين أروح»: what stands before a wish to go out is why, not
  // what. When none of it names a thing the guide has, the wish is what is left
  // to answer; not after «أبي», which is for a thing (the web's note).
  Answer none() {
    var wish = -1;
    for (var i = 1; i < raw.length && wish < 0; i++) {
      if (isTopicless(raw.sublist(i).join(' '))) wish = i;
    }
    final why = raw.take(wish < 0 ? 0 : wish).toList();
    if (why.isNotEmpty &&
        !rulesOut(why.last) &&
        !raw.any(notHere.contains) &&
        !why.any(_askedFor.hasMatch)) {
      return thePicks(picksAsHits());
    }
    // «يعطيج العافية على المساعدة», «تتكلمين إنجليزي؟»: said to her, with
    // nothing in it the guide could look for.
    final act = read.said ?? addressed(q);
    return act != null
        ? _answer(
            const [],
            fallback: true,
            special: SocialSpecial(act),
            opener: opener,
          )
        : _answer(const [], opener: opener);
  }

  if (ordered.isEmpty && !hits.any(answers)) return none();

  var k = 0;
  final kept = [
    for (final h in hits)
      if (h.doc.kind == 'place' ? k++ < ordered.length : answers(h)) h,
  ];
  k = 0;
  final outHits = [
    for (final h in kept) h.doc.kind == 'place' ? ordered[k++] : h,
  ];
  // «قهوة جنبي», with no area and no place named: near WHERE is asked, with
  // the topic's places under it (the web's U23).
  final mentioned = ordered.any((h) {
    final title = tokenize(h.doc.title);
    final own = title
        .where((t) => said.contains(t) && _kindOf(t, index) == null)
        .length;
    return own > 0 && own * 2 >= title.length;
  });
  // «shisha near the sea», «مطعم قريب من البحر»: near a thing, not near them.
  var there = false;
  for (var i = 0; i + 1 < raw.length; i++) {
    if (_nearThing.hasMatch(raw[i]) && words.contains(raw[i + 1])) there = true;
  }
  if (raw.any(_nearWords.contains) &&
      !there &&
      areaSaid.isEmpty &&
      lead.isEmpty &&
      !mentioned &&
      ordered.isNotEmpty) {
    return _answer(outHits, special: const NearSpecial(), opener: opener);
  }
  // «أحسن من المركز العلمي»: the name was said to be left out, not to be had.
  final missed = compared
      ? const <String>[]
      : _missedWords(q, index, ordered, lead.isNotEmpty);
  // The place named has to answer what the question is FOR: a word that is
  // missed is only owned up to when the place answers another that says what it
  // IS. A stray word of its text, a season or an hour is not that, and the
  // honest answer is none (the web's note).
  if (lead.isEmpty && raw.any(notHere.contains)) return none();
  if (missed.isNotEmpty && lead.isEmpty) {
    final top = ordered.first;
    final guessed = top.guessed ?? const <String>[];
    final name = tokenize(
      '${top.doc.title} ${top.doc.keywords.firstOrNull ?? ''}',
    );
    bool says(String x) =>
        !isW(x, (r) => w.hours.contains(r) || w.weather.contains(r)) &&
        (_kindOf(x, index) != null ||
            isFor(top, x) ||
            // «Souq Sha», on its way to a name, is that name's so far.
            (x == raw.last && name.any((m) => m.startsWith(x))));
    if (![
      ...top.tokens,
      ...guessed,
    ].any((x) => guessed.contains(x) || says(x))) {
      return none();
    }
  }
  return _answer(
    outHits,
    opener: opener,
    missed: missed.isEmpty ? null : missed,
  );
}

/// The ordered places behind [answerOrder]'s hits — what the answer and the
/// chat's cards are made of.
List<Place> placesOf(List<SearchHit> hits, List<Place> places) {
  final bySlug = {for (final p in places) p.slug: p};
  return [
    for (final h in hits)
      if (h.doc.kind == 'place') ?bySlug[_slugOf(h)],
  ];
}
