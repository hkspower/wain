/// The answers that are not «where»: a fact about a place, which café, and what
/// is on in Kuwait. The port of the web's told.ts, sentence for sentence:
/// `test/told_test.dart` replays its answers.
///
/// answer_wants.dart reads the question and answer_order.dart hands it on as
/// `wants`; this turns it into her words and the rows under them, for the
/// search and for سالم's chat alike.
///
/// Every sentence has a name its recording goes by (`key`) or the recording that
/// stands in for it (`clip`), and most have both: one with neither hands the
/// whole answer to the phone's own voice.
library;

import 'answer_wants.dart';
import 'facts.dart';
import 'facts.g.dart';
import 'models.dart';
import 'search.dart' show normalise, tokenize;
import 'text_kit.dart' show toArabicDigits;
import 'voice_lines.dart' show SpeechPart, closedPart;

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

SpeechPart _line(
  String text, {
  String? clip,
  String? key,
  bool note = false,
  bool spare = false,
}) {
  final say = sayTimes(text);
  final same = say == text;
  return SpeechPart(
    key: key,
    text: same ? text : keepTimes(text),
    say: same ? null : say,
    note: note,
    clip: clip,
    spare: spare,
  );
}

SpeechPart _note(String text, {String? clip, String? key}) =>
    _line(text, clip: clip, key: key, note: true);

/// Beside the answer, and no loss when it is only read.
SpeechPart _aside(String text, String key) =>
    _line(text, key: key, note: true, spare: true);

final _ended = RegExp(r'[.؟!]$');
String _stop(String text) => _ended.hasMatch(text) ? text : '$text.';

/// A phone number is read out a digit at a time, not as twenty-two million.
SpeechPart _numberLine(String before, String number, String clip) {
  final digits = toArabicDigits(number);
  return SpeechPart(
    text: '$before$digits.',
    say: '$before${digits.split('').join(' ')}.',
    clip: clip,
  );
}

/// Who to ring, said after «ما عندي»: the honest end of a fact nobody proved.
/// Aloud the number is «قدامك»: it is a button under the answer.
SpeechPart _unknown(String what, String clip, PlaceFacts? f) =>
    f?.number != null
    ? _numberLine('$what اتصل فيهم قبل لا تروح: ', f!.number!, '$clip-call')
    : _line('$what اسألهم قبل لا تروح.', clip: '$clip-ask');

final _parking = RegExp('موا?قف');

/// What a place's record says about the thing asked, or that it does not say.
List<SpeechPart> factParts(Place place, String what) {
  final Place(:slug, nameAr: name) = place;
  final f = placeFacts(slug);
  final also = [if (f?.noteAr != null) _aside(_stop(f!.noteAr!), 'note-$slug')];
  // Asked when it opens, a place that is gone is answered with that.
  if (place.closed != null) return [closedPart(place), ...also];
  final own = '$what-$slug';
  switch (what) {
    case 'hours':
      return f?.hoursAr != null
          ? [
              _line(
                '$name: ${_stop(f!.hoursAr!)}',
                clip: 'any-hours',
                key: own,
              ),
              ...also,
            ]
          : [_unknown('ما عندي أوقات $name بالضبط.', 'any-hours', f), ...also];
    case 'entry':
      return f?.entryAr != null
          ? [
              _line(
                'دخول $name: ${_stop(f!.entryAr!)}',
                clip: 'any-entry',
                key: own,
              ),
              ...also,
            ]
          : [_unknown('ما عندي سعر الدخول حق $name.', 'any-entry', f)];
    case 'phone':
      return [
        f?.number != null
            ? _numberLine('رقم $name: ', f!.number!, 'any-phone')
            : f?.instagram != null
            ? _line(
                'ما عندي رقم $name، بس هذا حسابهم بالانستقرام.',
                clip: 'any-phone-instagram',
              )
            : _line('ما عندي رقم $name.', clip: 'any-phone-none'),
      ];
    case 'instagram':
      return [
        f?.instagram != null
            ? _line('هذا انستقرام $name.', clip: 'any-instagram')
            : _line('ما عندي انستقرام $name.', clip: 'any-instagram-none'),
      ];
    case 'website':
      return [
        f?.website != null
            ? _line('هذا موقع $name على النت.', clip: 'any-website')
            : _line('ما عندي موقع $name على النت.', clip: 'any-website-none'),
      ];
    case 'booking':
      return f?.status == 'booking'
          ? [
              _line(
                f!.noteAr != null
                    ? '$name: ${_stop(f.noteAr!)}'
                    : '$name بحجز.',
                clip: 'any-booking',
                key: own,
              ),
            ]
          : [_unknown('ما أدري إذا $name بحجز.', 'any-booking', f)];
    case 'parking':
      final said = [
        f?.entryAr,
        f?.noteAr,
      ].nonNulls.where(_parking.hasMatch).firstOrNull;
      return [
        said != null
            ? _line('$name: ${_stop(said)}', clip: 'any-parking', key: own)
            : _line('ما عندي شي عن مواقف $name.', clip: 'any-parking-none'),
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

/// «جرّب …»: the café, where it is, and what it is known for.
SpeechPart _cafePart(Cafe c) => _line(
  'جرّب ${c.nameAr ?? c.name} ب${c.areaAr}'
  '${c.atAr != null ? '، ${c.atAr}' : ''}. ${_stop(c.knownForAr)}',
  clip: 'any-closest',
  key: 'cafe-${c.id}',
);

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
              _note(
                'ما عندي ${_that[kind]}$there، بس هذي كافيهات هناك.',
                clip: 'any-cafe-kind',
              ),
            _cafePart(top),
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
final _match = RegExp('مبار(?:ا|يا)|ماتش(?!ا)|match(?!a)');

const _trendTitle = {
  'event': 'فعاليات الكويت',
  'season': 'موسمه الحين',
  'food': 'أكل وقهوة',
  'place': 'أماكن جديدة',
  'sport': 'رياضة وسباقات',
};

/// Something that is on: when and where, then what it is. One that ends has no
/// recording, and is «هذا أهم شي صاير بالكويت، والتفاصيل قدامك» (`any-trend`).
List<SpeechPart> _trendParts(Trend t, String clip) => [
  _line(
    '${t.titleAr}: ${[t.whenAr, t.whereAr].nonNulls.join('، ')}.',
    clip: clip,
    key: 'trend-${t.id}',
  ),
  _aside(_stop(t.whatAr), 'trend-${t.id}-what'),
];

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
        _note('ما عندي من هالنوع الحين، بس هذا اللي صاير.', key: 'trends-none')
      else if (_match.hasMatch(text))
        _note(
          'ما عندي جدول المباريات، بس هذي رياضة وسباقات صايرة.',
          key: 'trends-matches',
        ),
      // The card that was tapped is one thing and not «أهم شي صاير».
      ..._trendParts(top, top.id == first ? 'any-hours' : 'any-trend'),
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
            tokenize(said).isNotEmpty
                ? _line(
                    'ما عندي «$said» بالدليل، فما أعرف عنه هالشي.',
                    clip: 'any-unlisted',
                  )
                : _line(
                    'أي مكان تقصد؟ قول لي اسمه وأقول لك.',
                    key: 'which-place',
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
