/// The answers that are not «where»: a fact about a place, which café, and what
/// is on in Kuwait. The port of the web's told.ts, sentence for sentence:
/// `test/told_test.dart` replays its answers.
///
/// answer_wants.dart reads the question and answer_order.dart hands it on as
/// `wants`; this turns it into her words and the rows under them, for the
/// search and for سالم's chat alike.
library;

import 'answer_wants.dart';
import 'facts.dart';
import 'facts.g.dart';
import 'models.dart';
import 'search.dart' show normalise, tokenize;
import 'text_kit.dart' show toArabicDigits;
import 'voice_lines.dart' show SpeechPart;

class Told {
  /// Her words, in place of the usual answer. None: that one stands, and the
  /// rows go under it.
  final List<SpeechPart> parts;

  /// A fact's place, with what can be pressed: its phone, its account, its site.
  final ({String slug, String what, PlaceFacts? facts})? fact;

  /// Its heading, and the cafés, the best answer first.
  final ({String title, List<Cafe> list})? cafes;
  final ({String title, List<Trend> list})? trends;
  const Told({required this.parts, this.fact, this.cafes, this.trends});
}

/// The space before «ص» and «م» does not break: «٩ ص» on two lines reads as
/// two things (`keepTimes` on the web).
String keepTimes(String text) => text.replaceAllMapped(
  RegExp(r'([٠-٩]) (ص|م)(?=[\s،.]|$)'),
  (m) => '${m[1]}\u00A0${m[2]}',
);

SpeechPart _line(String text, {bool note = false}) {
  final say = sayTimes(text);
  return say == text
      ? SpeechPart(text: text, note: note)
      : SpeechPart(text: keepTimes(text), say: say, note: note);
}

SpeechPart _note(String text) => _line(text, note: true);
final _ended = RegExp(r'[.؟!]$');
String _stop(String text) => _ended.hasMatch(text) ? text : '$text.';

/// A phone number is read out a digit at a time, not as twenty-two million.
SpeechPart _numberLine(String before, String number) {
  final digits = toArabicDigits(number);
  return SpeechPart(
    text: '$before$digits.',
    say: '$before${digits.split('').join(' ')}.',
  );
}

/// Who to ring, said after «ما عندي»: the honest end of a fact nobody proved.
SpeechPart _unknown(String what, PlaceFacts? f) => f?.number != null
    ? _numberLine('$what اتصل فيهم قبل لا تروح: ', f!.number!)
    : _line('$what اسألهم قبل لا تروح.');

final _parking = RegExp('موا?قف');

/// What a place's record says about the thing asked, or that it does not say.
List<SpeechPart> factParts(Place place, String what) {
  final name = place.nameAr;
  final f = placeFacts(place.slug);
  final also = [if (f?.noteAr != null) _note(_stop(f!.noteAr!))];
  // Asked when it opens, a place that is gone is answered with that.
  if (place.closed != null) {
    return [_line('$name: ${_stop(place.closed!)}'), ...also];
  }
  switch (what) {
    case 'hours':
      return f?.hoursAr != null
          ? [_line('$name: ${_stop(f!.hoursAr!)}'), ...also]
          : [_unknown('ما عندي أوقات $name بالضبط.', f), ...also];
    case 'entry':
      return f?.entryAr != null
          ? [_line('دخول $name: ${_stop(f!.entryAr!)}'), ...also]
          : [_unknown('ما عندي سعر الدخول حق $name.', f)];
    case 'phone':
      return f?.number != null
          ? [_numberLine('رقم $name: ', f!.number!)]
          : [
              _line(
                f?.instagram != null
                    ? 'ما عندي رقم $name، بس هذا حسابهم بالانستقرام.'
                    : 'ما عندي رقم $name.',
              ),
            ];
    case 'instagram':
      return [
        _line(
          f?.instagram != null
              ? 'هذا انستقرام $name.'
              : 'ما عندي انستقرام $name.',
        ),
      ];
    case 'website':
      return [
        _line(
          f?.website != null ? 'هذا موقع $name على النت.' : 'ما عندي موقع $name على النت.',
        ),
      ];
    case 'booking':
      return f?.status == 'booking'
          ? [
              _line(
                f!.noteAr != null
                    ? '$name: ${_stop(f.noteAr!)}'
                    : '$name بحجز.',
              ),
            ]
          : [_unknown('ما أدري إذا $name بحجز.', f)];
    case 'parking':
      final said = [
        f?.entryAr,
        f?.noteAr,
      ].nonNulls.where(_parking.hasMatch).firstOrNull;
      return [
        _line(
          said != null ? '$name: ${_stop(said)}' : 'ما عندي شي عن مواقف $name.',
        ),
      ];
  }
  return const [];
}

/// A tag after «كافيه»: what makes it that one.
const _that = {
  'specialty': 'قهوة مختصة',
  'roastery': 'محمصة',
  'matcha': 'ماتشا',
  'quiet': 'كافيه هادي',
  'work': 'كافيه ينفع للشغل والدراسة',
  'family': 'كافيه حق العيال',
  'sea': 'كافيه على البحر',
  'outdoor': 'كافيه بقعدات برا',
  'late': 'كافيه لآخر الليل',
  'early': 'كافيه يفتح بدري',
  'drive-thru': 'قهوة درايف ثرو',
  'dessert': 'حلو وقهوة',
  'breakfast': 'كافيه حق الريوق',
  'traditional': 'قهوة شعبية',
};

/// The heading over cafés of one kind.
const kCafeTitles = {
  'specialty': 'قهوة مختصة',
  'roastery': 'محامص',
  'matcha': 'ماتشا',
  'quiet': 'كافيهات هادية',
  'work': 'كافيهات تنفع للشغل والدراسة',
  'family': 'كافيهات حق العيال',
  'sea': 'كافيهات على البحر',
  'outdoor': 'كافيهات بقعدات برا',
  'late': 'كافيهات لآخر الليل',
  'early': 'كافيهات تفتح بدري',
  'drive-thru': 'قهوة درايف ثرو',
  'dessert': 'حلو وقهوة',
  'breakfast': 'كافيهات حق الريوق',
  'traditional': 'قهاوي شعبية',
};

/// Sorted by [by], and what ties keeps its order, as `Array#sort` does.
List<T> _ranked<T>(Iterable<T> list, int Function(T a, T b) by) {
  final kept = list.indexed.toList()
    ..sort((a, b) {
      final n = by(a.$2, b.$2);
      return n != 0 ? n : a.$1.compareTo(b.$1);
    });
  return [for (final (_, x) in kept) x];
}

/// The cafés that answer: every tag asked for first, then the ones with some
/// of them.
List<Cafe> cafesFor(List<String> tags, [String? area]) {
  final from = area != null ? cafesIn(area) : kCafes;
  if (tags.isEmpty) return from;
  int n(Cafe c) => tags.where(c.tags.contains).length;
  return _ranked(from.where((c) => n(c) > 0), (a, b) => n(b) - n(a));
}

Told? _cafesTold(CafesWanted wants, bool elsewhere) {
  // A place asked for by name is that place («قهوة بالأفنيوز»), not a list.
  if (wants.slug != null) return null;
  final area = wants.area;
  final kind = wants.tags.firstOrNull;
  var list = cafesFor(wants.tags, area);
  // None of that kind there, and some of another: say which part is missing.
  final missed = list.isEmpty && area != null && kind != null;
  if (missed) list = cafesIn(area);
  final top = list.firstOrNull;
  if (top == null) return null;
  final there = area != null ? ' ب$area' : '';
  return Told(
    // Asked for a kind the guide's own places cannot answer, or in a part of
    // Kuwait it has none in («كافيه بالجهراء»), the café is the answer. «قهوة
    // بالسالمية» keeps the guide's, with these under it.
    parts: kind == null && !elsewhere
        ? const []
        : [
            if (missed)
              _note('ما عندي ${_that[kind]}$there، بس هذي كافيهات هناك.'),
            _line(
              'جرّب ${top.nameAr ?? top.name} ب${top.areaAr}'
              '${top.atAr != null ? '، ${top.atAr}' : ''}. ${_stop(top.knownForAr)}',
            ),
          ],
    cafes: (
      title: '${kind != null && !missed ? kCafeTitles[kind] : 'كافيهات'}$there',
      list: list,
    ),
  );
}

/// What is on: this week's first, then what comes after it; and in each, what
/// somebody can go to before a cold spell or a holiday.
List<Trend> trendsFor(String? about, [DateTime? now]) {
  final soon = {for (final t in trendsWithin(now)) t.id};
  int rank(Trend t) =>
      (soon.contains(t.id) ? 0 : 2) +
      (t.placeSlug != null || t.url != null || t.instagram != null ? 0 : 1);
  return _ranked(
    liveTrends(now).where((t) => about == null || t.kind == about),
    (a, b) => rank(a) - rank(b),
  );
}

/// What a question about what is on is after, past its kind, and how a record
/// that has it is written: «معرض» is not a concert on Friday.
final _after = [
  (RegExp('خيم|خيام|camp'), RegExp('تخييم')),
  (RegExp('كشت'), RegExp('كشت')),
  (RegExp('معرض|معارض|بازار|سوق'), RegExp('معرض|سوق')),
  (RegExp('حفل|كونسرت|concert|غنا'), RegExp('حفل|غنا|اغاني|اوركسترا')),
  (RegExp('ماراثون|ركض|marathon|run'), RegExp('ماراثون|ركض')),
  (RegExp('خيل|فروسيه|horse'), RegExp('خيل|فروسيه')),
];

/// «فعاليات للعيال» is not only events: most of what is new for them is a place.
final _forKids = RegExp('عيال|اطفال|يهال|kids');
final _hasKids = RegExp('عيال|العاب (?:نفخ|ناعمه|زفاري)|عوايل');
final _fashion = RegExp('ترند|trend');
final _match = RegExp('مبارا|ماتش|match');

const _trendTitle = {
  'event': 'فعاليات الكويت',
  'season': 'موسمه الحين',
  'food': 'أكل وقهوة',
  'place': 'أماكن جديدة',
  'sport': 'رياضة وسباقات',
};

Told? _trendsTold(String? about, DateTime now, String asked, String? first) {
  final text = normalise(asked);
  final fashion = about == null && _fashion.hasMatch(text);
  final kids = _forKids.hasMatch(text);
  final kind = kids ? null : about;
  var list = trendsFor(kind, now);
  final none = kind != null && list.isEmpty;
  if (none) list = trendsFor(null, now);
  void front(bool Function(Trend t) test) =>
      list = [...list.where(test), ...list.where((t) => !test(t))];
  String said(Trend t) => normalise('${t.titleAr} ${t.whatAr}');
  if (kids) front((t) => _hasKids.hasMatch(said(t)));
  for (final (asks, has) in _after) {
    if (asks.hasMatch(text)) front((t) => has.hasMatch(said(t)));
  }
  // «شنو الترند؟» is where people have started going and what they are eating,
  // the newest first, and none of it has an end.
  if (fashion) {
    bool inFashion(Trend t) =>
        (t.kind == 'place' || t.kind == 'food') && t.until == null;
    list = [
      ..._ranked(
        list.where(inFashion),
        (a, b) => (b.from ?? '').compareTo(a.from ?? ''),
      ),
      ...list.where((t) => !inFashion(t)),
    ];
  }
  if (first != null) front((t) => t.id == first);
  final top = list.firstOrNull;
  if (top == null) return null;
  return Told(
    parts: [
      if (none)
        _note('ما عندي من هالنوع الحين، بس هذا اللي صاير.')
      else if (_match.hasMatch(text))
        _note('ما عندي جدول المباريات، بس هذي رياضة وسباقات صايرة.'),
      _line(
        '${top.titleAr}: ${[top.whenAr, top.whereAr].nonNulls.join('، ')}.',
      ),
      _line(_stop(top.whatAr), note: true),
    ],
    trends: (
      title: kids
          ? 'صاير بالكويت، والعيال أول'
          : fashion
          ? 'ترند الكويت'
          : kind != null && !none
          ? _trendTitle[kind]!
          : 'صاير بالكويت',
      list: list,
    ),
  );
}

/// The words that ask, which name no place.
final _asking = RegExp(
  r'^(?:متي|كم|جم|بكم|بجم|هل|شلون|وين|شنو|وش|شو|ايش|عندهم|عندكم|عندك|فيه|في|هناك|عليه|حق|اليوم|باجر|الحين|بالضبط|لو سمحت|when|what|how|much|is|the|does)$',
);
final _notALetter = RegExp(r'[^\p{L}\p{N}]', unicode: true);

/// Her answer to a question that is not «where», or null to answer it as
/// before. [asked] is the question, [elsewhere] that the guide has nothing in
/// the area it names, and [first] the thing that is on whose card was tapped.
Told? tell(
  Wants? wants,
  Iterable<Place> places, {
  String asked = '',
  bool elsewhere = false,
  String? first,
  DateTime? now,
}) {
  switch (wants) {
    case null:
      return null;
    case CafesWanted():
      return _cafesTold(wants, elsewhere);
    case TrendsWanted(:final about):
      return _trendsTold(about, now ?? DateTime.now(), asked, first);
    case FactWanted(:final what, :final slug):
      final place = places.where((p) => p.slug == slug).firstOrNull;
      if (place == null) {
        // «متى يفتح بيت القرين؟»: a place was said, and the guide does not
        // have it.
        final said = (factAsked(asked)?.rest ?? '')
            .split(RegExp(r'\s+'))
            .where(
              (w) =>
                  w.isNotEmpty &&
                  !_asking.hasMatch(normalise(w).replaceAll(_notALetter, '')),
            )
            .join(' ');
        return Told(
          parts: [
            _line(
              tokenize(said).isNotEmpty
                  ? 'ما عندي «$said» بالدليل، فما أعرف عنه هالشي.'
                  : 'أي مكان تقصد؟ قول لي اسمه وأقول لك.',
            ),
          ],
        );
      }
      return Told(
        parts: factParts(place, what),
        fact: (slug: place.slug, what: what, facts: placeFacts(place.slug)),
      );
  }
}
