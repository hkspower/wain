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
import 'models.dart';
import 'search.dart';
import 'search_data.g.dart' show kGoogleFigures, kNearWords, kNegators;
import 'salem_followup.dart' show readSocial;
import 'social_act.dart';
import 'voice_lines.dart'
    show
        ElsewhereSpecial,
        NearSpecial,
        SocialSpecial,
        Special,
        isKuwaitNight,
        isMorningPlace,
        isSummerMonth;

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

final Set<String> _asksOutside = _fold(const [
  'ليل',
  'ليله',
  'سهره',
  'سهر',
  'اسهر',
  'نسهر',
  'مغرب',
  'غروب',
  'عشا',
  'عشاء', //
  'اتعشى', 'نتعشى', 'تعشى', 'برا', 'بره', 'مكشوف', 'بحر', 'شاطئ', 'شواطئ', //
  'بيتش', 'بر', 'كشته', 'صحراء', 'حديقه', 'حدائق',
]);

/// Words that ask to be inside. «مكيّف» folds to «مكيف».
final Set<String> _asksInside = _fold(const [
  'داخلي',
  'داخل',
  'مكيف',
  'مكيفه',
  'مسكر',
  'مغلق',
  'indoor',
]);
final Set<String> _asksCheap = _fold(const [
  'رخيص',
  'رخيصه',
  'ارخص',
  'ميزانيه',
  'ميزانيتي',
  'ميزانيتنا',
  'اقتصادي',
  'بلاش',
  'ببلاش',
  'دينار',
  'دنانير',
]);

/// «ما يكلف» is «مو غالي» said another way: read with the negator.
final Set<String> _dear = _fold(const [
  'غالي',
  'غاليه',
  'مكلف',
  'يكلف',
  'تكلف',
]);

/// The hour said as an hour, not a meal (`HOURS` on the web).
final Set<String> _hours = _fold(const [
  'صبح', 'صباحا', 'بدري', 'ظهر', 'ليل', 'ليله', 'مغرب', 'غروب', //
  'morning', 'night', 'tonight',
]);

/// «داخل الكويت»: the country, not a setting (`COUNTRY` on the web).
final Set<String> _country = _fold(const ['كويت', 'ديره', 'بلد']);

/// The part of the day a question names, by a meal or by the hour.
enum DayPart { morning, midday, evening }

/// «فطور», «وين أتغدى», «عشا» — and «الصبح», «الظهر», «الليلة». The web's
/// `ASKS_PART`, in the same order.
final List<(DayPart, Set<String>)> _asksPart = [
  (
    DayPart.morning,
    _fold(const [
      'فطور', 'فطار', 'افطر', 'نفطر', 'ريوق', 'اتريق', 'نتريق', 'تريق', //
      'صبح', 'صباحا', 'بدري', 'breakfast', 'morning',
    ]),
  ),
  (
    DayPart.midday,
    _fold(const [
      'غدا', 'غداء', 'اتغدى', 'نتغدى', 'تغدى', 'اتغدا', 'نتغدا', 'اتغده', //
      'نتغده', 'ظهر', 'lunch', 'noon',
    ]),
  ),
  (
    DayPart.evening,
    _fold(const [
      'عشا', 'عشاء', 'اتعشى', 'نتعشى', 'تعشى', 'ليل', 'ليله', 'سهره', 'سهر', //
      'اسهر', 'نسهر', 'مغرب', 'غروب', 'dinner', 'night', 'evening', 'tonight',
    ]),
  ),
];

/// How a place's best time names each part — what the asked part is held to.
final Map<DayPart, RegExp> _partOfBest = {
  DayPart.morning: RegExp('(الصبح|بدري|الفطور|الريوق)'),
  DayPart.midday: RegExp('(الظهر|الغدا)'),
  DayPart.evening: RegExp('(المغرب|الغروب|الليل|ليالي|العشا|السهر)'),
};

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
          _country.contains(raw[i + 1])) {
        continue;
      }
      return true;
    }
    return false;
  }

  var notDear = false;
  for (var i = 0; i < raw.length; i++) {
    if (_dear.contains(raw[i]) && raw.take(i).any(_negators.contains)) {
      notDear = true;
    }
  }
  // One part, or none: «فطور وعشا» names no single hour to hold places to.
  final parts = [
    for (final (part, set) in _asksPart)
      if (has(set)) part,
  ];
  return (
    outside: has(_asksOutside),
    cheap: has(_asksCheap) || notDear,
    inside: has(_asksInside),
    part: parts.length == 1 ? parts.first : null,
  );
}

/// The multiplier the season, the price and the hour asked for put on one
/// place's score.
double answerFactor(Place p, Asks asks, AnswerClock clock) {
  var f = 1.0;
  // A place whose best time is another part of the day than the one asked
  // for; one that names no part, or names this one too, is left alone.
  final part = asks.part;
  if (part != null && p.bestTimeAr.isNotEmpty) {
    final best = p.bestTimeAr;
    final fits = _partOfBest[part]!.hasMatch(best);
    final other = DayPart.values.any(
      (k) => k != part && _partOfBest[k]!.hasMatch(best),
    );
    if (!fits && other) f *= kOtherPart;
  } else if (part == null &&
      p.bestTimeAr.isNotEmpty &&
      isKuwaitNight(clock.hour) &&
      isMorningPlace(p)) {
    // No hour asked for, so the hour it IS: a market that packs up by noon is
    // not an answer at eight in the evening (8 October).
    f *= kOtherPart;
  }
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
}) {
  final slot = _slots.firstWhere((s) => s.when(clock));
  final scored = <({Place p, int i, int n, int fits})>[];
  for (var i = 0; i < places.length; i++) {
    final p = places[i];
    final n = slot.tags.where(p.tagsAr.contains).length;
    if (n == 0) continue;
    if (slot.indoorOnly && p.setting != 'indoor') continue;
    if (slot.outdoorOnly && p.setting == 'indoor') continue;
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
({String query, SocialSpecial? social, SocialAct? opener}) readQuestion(
  String typed,
) {
  final read = readSocial(typed);
  final social = read.social;
  if (social != null) {
    return (
      query: '',
      social: SocialSpecial(social.act, social.opener),
      opener: null,
    );
  }
  return (query: read.rest, social: null, opener: read.opener);
}

final RegExp _nonWordChars = RegExp(r'[^\p{L}\p{N}]', unicode: true);
final RegExp _countrySide = RegExp(r'^(داخل|برا|بره)$');
final RegExp _space = RegExp(r'\s+');

/// Counts, ages and how many are coming (`COUNT` on the web).
final RegExp _count = RegExp(
  r'^(\p{N}+|اشخاص|شخصين?|نفر|انفار|عمره[ما]?|سن(ه|تين|ين|وات)|واحد|اثنين|(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر)ه?|ثمانيه)$',
  unicode: true,
);
final RegExp _withWord = RegExp(r'^(مع|ويا)$');

/// «X ولا Y», «X أو Y»: two things, and the list answers both.
final Set<String> _either = _fold(const ['ولا', 'او', 'وبعدين', 'or']);
final RegExp _compared = RegExp(
  r'(^|\s)(ارخص|اغلي|احسن|افضل|اكبر|اصغر|ابعد|اقرب|احلي|غير)\s+(من|عن)\s',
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
  final either = raw.any(_either.contains);
  bool asked(String w) => [w, ...declitic(w)].any(
    (r) =>
        _asksInside.contains(r) || _asksCheap.contains(r) || _dear.contains(r),
  );
  final units = [
    for (final u in query.split(RegExp(r'\s+')))
      if (u.replaceAll(_nonWordChars, '').isNotEmpty)
        u.replaceAll(_nonWordChars, ''),
  ];
  return [
    for (final w in words.where(
      (w) =>
          !sure.contains(w) &&
          !asked(w) &&
          !_count.hasMatch(w) &&
          !company.contains(w) &&
          // Asked for by name: only a word naming another kind of place.
          (!named ||
              ![null, top.doc.category].contains(_kindOf(w, index)) &&
                  // A mall named holds cafés and restaurants (the web's note).
                  !(top.doc.category == 'shopping' &&
                      const {
                        'coffee',
                        'restaurants',
                        'fastfood',
                      }.contains(_kindOf(w, index)))) &&
          (!either || !ordered.any((h) => h.tokens.contains(w))) &&
          // A kind of place the guide has is not something it lacks.
          (named || _kindOf(w, index) == null),
    ))
      // Only what was typed is said back: a rewrite's words are not.
      ?units.cast<String?>().firstWhere((u) {
        final t = tokenize(u!);
        if (t.isEmpty) return false;
        return [t.first, ...declitic(t.first)].contains(w);
      }, orElse: () => null),
  ];
}

/// The search's hits in the order the answer gives them; only place hits
/// move, among the slots places already hold. [fallback] when the question
/// had no topic — or was a greeting, or «قريب مني» — and these are the hour's
/// default picks. [special], [opener] and [missed] are what was read beside
/// the order (the web's `answerOrder`, 8 October). [query] may be the typed
/// message; the hits must have been searched for the question WITHOUT the
/// greeting — see [readQuestion].
({
  List<SearchHit> hits,
  bool fallback,
  Special? special,
  SocialAct? opener,
  List<String>? missed,
})
answerOrder(
  String query,
  List<SearchHit> hits,
  SearchIndex index,
  List<Place> places, [
  AnswerClock? clock,
]) {
  final c = clock ?? kuwaitClock();
  final docs = {for (final d in index.docs) d.id: d};
  List<SearchHit> picksAsHits([List<Place>? from]) {
    final picked = <SearchHit>[];
    final picks = defaultPicks(from ?? places, c);
    for (var i = 0; i < picks.length; i++) {
      final doc = docs['place:${picks[i].slug}'];
      if (doc != null) picked.add(SearchHit(doc, 1 - i / 100, const []));
    }
    return picked;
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
    };
    return (
      hits: quiet.contains(social.act) ? const [] : picksAsHits(),
      fallback: true,
      special: social,
      opener: null,
      missed: null,
    );
  }
  final q = read.query;
  final opener = read.opener;
  if (isTopicless(q)) {
    return (
      hits: picksAsHits(),
      fallback: true,
      special: null,
      opener: opener,
      missed: null,
    );
  }
  if (isNearOnly(q)) {
    return (
      hits: picksAsHits(),
      fallback: true,
      special: const NearSpecial(),
      opener: opener,
      missed: null,
    );
  }
  final name = elsewhereNamed(q, index);
  if (name != null) {
    return (
      hits: const [],
      fallback: false,
      special: ElsewhereSpecial(name),
      opener: opener,
      missed: null,
    );
  }

  final asks = readAsks(q);
  final bySlug = {for (final p in places) p.slug: p};
  final words = readWords(q, index);
  final said = {
    for (final w in words) ...[w, ...declitic(w)],
  };
  final saidOrSyn = {for (final w in said) ...variantsOf(w)};
  // A price or indoor ask is covered only by a place that answers the topic
  // too; the hour is not covered at all (the web's U14).
  final typed = tokenize(q).toSet();
  bool isW(String w, bool Function(String) test) =>
      [w, ...declitic(w)].any(test);
  final counted = [
    for (final w in words)
      if (!isW(w, _hours.contains)) w,
  ];
  final topic = [
    for (final w in counted)
      if (!isW(
        w,
        (r) =>
            _asksCheap.contains(r) ||
            _dear.contains(r) ||
            (typed.contains(w) && _asksInside.contains(r)),
      ))
        w,
  ];

  // «أرخص من الأفنيوز» asks for somewhere else: a name after it goes last.
  final compared = _compared.hasMatch('${normalise(q)} ');
  // How many words of the question a place's own name takes (`namedBy`).
  int namedBy(SearchHit h) {
    final title = tokenize(h.doc.title);
    final latin = tokenize(h.doc.keywords.isEmpty ? '' : h.doc.keywords.first);
    if (title.isNotEmpty &&
        title.every(saidOrSyn.contains) &&
        title.any(said.contains)) {
      return title.length;
    }
    if (latin.isNotEmpty && latin.every(said.contains)) return latin.length;
    if (words.length > 1 &&
        words.every((w) => [w, ...declitic(w)].any(title.contains))) {
      return words.length;
    }
    return 0;
  }

  // When no place of the kind asked for fits the hour asked for, the hour
  // cannot choose among them (the web's U15).
  String? head;
  for (final w in words) {
    head = _kindOf(w, index);
    if (head != null) break;
  }
  final ofKind = [
    for (final p in places)
      if (head != null && docs['place:${p.slug}']?.category == head) p,
  ];
  final part = asks.part;
  final spare =
      part != null &&
          ofKind.isNotEmpty &&
          !ofKind.any((p) => _partOfBest[part]!.hasMatch(p.bestTimeAr))
      ? head
      : null;

  final scored = <({SearchHit h, int named, double s})>[];
  for (final h in hits) {
    if (h.doc.kind != 'place') continue;
    final p = bySlug[_slugOf(h)];
    final nb = namedBy(h);
    final named = compared ? -nb.sign : nb;
    final loose = spare != null && h.doc.category == spare;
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
    final onTopic = topic.isEmpty || hit.any(topic.contains);
    final cover = counted.isNotEmpty
        ? 0.4 + 0.6 * (onTopic ? hit.length / counted.length : 0)
        : 1.0;
    final title = tokenize(h.doc.title);
    final share = title.isNotEmpty
        ? title.where((t) => t != 'كويت' && said.contains(t)).length /
              title.length
        : 0.0;
    scored.add((
      h: h,
      named: named,
      s: h.score * factor * cover * (1 + 0.5 * share),
    ));
  }
  // Stable, as `Array#sort` is.
  void sortStable(
    int Function(
      ({SearchHit h, int named, double s}) x,
      ({SearchHit h, int named, double s}) y,
    )
    cmp,
  ) {
    final d = [for (var i = 0; i < scored.length; i++) (i, scored[i])];
    d.sort((x, y) {
      final r = cmp(x.$2, y.$2);
      return r != 0 ? r : x.$1.compareTo(y.$1);
    });
    for (var i = 0; i < scored.length; i++) {
      scored[i] = d[i].$2;
    }
  }

  sortStable((a, b) {
    final n = b.named - a.named;
    return n != 0 ? n : b.s.compareTo(a.s);
  });

  // An area and a topic: the topic's places IN the area first (the web's
  // U26), read off the place's own area.
  final areaSaid = {
    for (final t in said)
      if (index.areaTerms.contains(t)) t,
  };
  bool isArea(String w) => [w, ...declitic(w)].any(areaSaid.contains);
  final besides = [
    for (final w in words)
      if (!isArea(w)) w,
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

    final kind = besides.any((w) => _kindOf(w, index) != null);
    final any = scored.any((x) => inArea(x.h) && onTopic(x.h));
    int rank(SearchHit h) => inArea(h) && onTopic(h)
        ? 2
        : inArea(h) && !kind && !any
        ? 1
        : 0;
    sortStable((a, b) {
      final n = b.named - a.named;
      return n != 0 ? n : rank(b.h) - rank(a.h);
    });
  }

  final lead = [
    for (final x in scored)
      if (x.named > 0) x,
  ];
  final rest = reorderByReviews<({SearchHit h, int named, double s})>(
    [
      for (final x in scored)
        if (x.named <= 0) x,
    ],
    (x) => x.s,
    (x) => _slugOf(x.h),
  );
  // A review lifts a place within its band, never over one that answers more
  // of the question.
  final was = {for (var i = 0; i < scored.length; i++) scored[i].h: i};
  for (var i = 1; i < rest.length; i++) {
    for (
      var j = i;
      j > 0 &&
          rest[j].h.tokens.length > rest[j - 1].h.tokens.length &&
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
  final raw = tokenize(q);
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
    final left = picksAsHits([
      for (final p in places)
        if (!out.contains('place:${p.slug}')) p,
    ]);
    if (out.isNotEmpty && left.isNotEmpty) {
      return (
        hits: left,
        fallback: true,
        special: null,
        opener: opener,
        missed: null,
      );
    }
  }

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
    final said1 = title
        .where((t) => said.contains(t) && _kindOf(t, index) == null)
        .length;
    return said1 > 0 && said1 * 2 >= title.length;
  });
  if (raw.any(_nearWords.contains) &&
      areaSaid.isEmpty &&
      lead.isEmpty &&
      !mentioned &&
      ordered.isNotEmpty) {
    return (
      hits: outHits,
      fallback: false,
      special: const NearSpecial(),
      opener: opener,
      missed: null,
    );
  }
  final missed = _missedWords(q, index, ordered, lead.isNotEmpty);
  return (
    hits: outHits,
    fallback: false,
    special: null,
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
