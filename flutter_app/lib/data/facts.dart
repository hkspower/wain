/// What is true about going to a place, the cafés people name, and what is on
/// in Kuwait: the port of the web's place-facts.ts, cafes.ts, trends.ts and
/// spoken-times.ts. The records are generated (facts.g.dart); what is still
/// worth offering is decided here, by Kuwait's clock.
library;

import 'facts.g.dart';

/// A place's record. A missing field means nobody could prove it, and is said
/// so rather than filled in.
class PlaceFacts {
  /// open, partly, outside, booking, doubtful or closed.
  final String status;
  final String? noteAr;

  /// For the eye: «كل يوم ٨ ص – ١١ م». Said aloud it goes through [sayTimes].
  final String? hoursAr;
  final String? entryAr;

  /// Eight digits, no +965.
  final String? phone;

  /// A seven-digit service line, when that is all the place has.
  final String? hotline;

  /// Without the @.
  final String? instagram;
  final String? website;

  /// The month it was last looked at, «2026-12».
  final String checked;

  const PlaceFacts({
    required this.status,
    this.noteAr,
    this.hoursAr,
    this.entryAr,
    this.phone,
    this.hotline,
    this.instagram,
    this.website,
    required this.checked,
  });

  /// The number to ring, whichever it has.
  String? get number => phone ?? hotline;
}

class Cafe {
  final String id;

  /// As the café writes it, in its own letters.
  final String name;
  final String? nameAr;
  final String areaAr;
  final String? atAr;
  final String knownForAr;
  final List<String> tags;
  final String? hoursAr;
  final String? instagram;
  final String? phone;
  final double? lat;
  final double? lng;
  final String checked;

  const Cafe({
    required this.id,
    required this.name,
    this.nameAr,
    required this.areaAr,
    this.atAr,
    required this.knownForAr,
    required this.tags,
    this.hoursAr,
    this.instagram,
    this.phone,
    this.lat,
    this.lng,
    required this.checked,
  });
}

class Trend {
  final String id;
  final String titleAr;
  final String whatAr;
  final String whereAr;
  final String? whenAr;

  /// Kuwait's days, both included: «2026-12-26».
  final String? from;
  final String? until;

  /// event, season, food, place or sport.
  final String kind;

  /// The guide's own page for where it happens.
  final String? placeSlug;
  final String? instagram;
  final String? url;
  final String checked;

  const Trend({
    required this.id,
    required this.titleAr,
    required this.whatAr,
    required this.whereAr,
    this.whenAr,
    this.from,
    this.until,
    required this.kind,
    this.placeSlug,
    this.instagram,
    this.url,
    required this.checked,
  });
}

PlaceFacts? placeFacts(String slug) => kPlaceFacts[slug];

/// A seven-digit service line has no country code in front of it.
String telUrl(String number) =>
    'tel:${number.length == 8 ? '+965' : ''}$number';
String instagramUrl(String handle) => 'https://www.instagram.com/$handle/';

// ── cafés ──────────────────────────────────────────────────────────────────

/// One spelling for an area however it is typed: «ابو حليفه», «الجهرا».
String _fold(String area) => area
    .replaceAll(RegExp('[أإآ]'), 'ا')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي')
    .replaceAll(RegExp('[\u064B-\u0652\u0621]'), '')
    .replaceAllMapped(RegExp(r'(^|\s)ال'), (m) => m[1]!)
    .trim();

/// Names people use for more than one of the areas (`WITHIN` on the web).
final Map<String, List<String>> _within = {
  for (final MapEntry(:key, :value) in const {
    'مدينة الكويت': ['شرق', 'المرقاب', 'المباركية', 'بنيد القار'],
    'الديرة': ['مدينة الكويت', 'شرق', 'المرقاب', 'المباركية', 'بنيد القار'],
    'الشويخ': ['الشويخ الصناعية'],
    'الشعب': ['الشعب البحري'],
  }.entries)
    _fold(key): [for (final a in value) _fold(a)],
};

/// The cafés of an area: the ones in it first, then the ones in its parts.
List<Cafe> cafesIn(String areaAr) {
  final area = _fold(areaAr);
  return [
    for (final a in [area, ...?_within[area]])
      ...kCafes.where((c) => _fold(c.areaAr) == a),
  ];
}

/// Google Maps, looking for the café by name: no pin of it was checked.
String cafeMapsUrl(Cafe cafe) {
  final kind =
      RegExp(
        'caf[eé]|coffee|roast|bakery|brunch|matcha',
        caseSensitive: false,
      ).hasMatch(cafe.name)
      ? ''
      : ' cafe';
  return 'https://www.google.com/maps/search/?api=1&query='
      '${Uri.encodeComponent('${cafe.name}$kind ${cafe.areaAr} Kuwait')}';
}

// ── what is on ─────────────────────────────────────────────────────────────

String _day(DateTime utc) => utc.toIso8601String().substring(0, 10);

/// Three months after it was looked at, a thing with no end stops being offered.
String _quietFrom(String checked) {
  final d = DateTime.parse('${checked}T00:00:00Z');
  return _day(DateTime.utc(d.year, d.month + 3, d.day));
}

/// Kuwait's day, «2026-12-23».
String kuwaitDay([DateTime? now]) =>
    _day((now ?? DateTime.now()).toUtc().add(const Duration(hours: 3)));

/// Everything still worth telling somebody: what has an end first, the soonest
/// to end in front, then what has none.
List<Trend> liveTrends([DateTime? now]) {
  final today = kuwaitDay(now);
  final live = [
    for (final t in kTrends)
      if (t.until != null
          ? t.until!.compareTo(today) >= 0
          : _quietFrom(t.checked).compareTo(today) > 0)
        t,
  ];
  final ends = [
    for (final (i, t) in live.indexed)
      if (t.until != null) (i, t),
  ];
  // `Array#sort` keeps the order of what ties.
  ends.sort((a, b) {
    final byEnd = a.$2.until!.compareTo(b.$2.until!);
    if (byEnd != 0) return byEnd;
    final byStart = (a.$2.from ?? '').compareTo(b.$2.from ?? '');
    return byStart != 0 ? byStart : a.$1.compareTo(b.$1);
  });
  return [for (final (_, t) in ends) t, ...live.where((t) => t.until == null)];
}

/// What somebody can go to in the next [days] days, today included.
List<Trend> trendsWithin([DateTime? now, int days = 7]) {
  final last = _day(
    DateTime.parse('${kuwaitDay(now)}T00:00:00Z').add(Duration(days: days - 1)),
  );
  return [
    for (final t in liveTrends(now))
      if (t.from == null || t.from!.compareTo(last) <= 0) t,
  ];
}

// ── a timetable, as a person says it ───────────────────────────────────────

const _time = '([٠-٩]{1,2})(?::([٠-٩]{2}))?';
const _part = '(ص|م|الفجر|الصبح|الظهر|العصر|المغرب|بالليل)';
const _past = {'٠٠': '', '١٥': ' وربع', '٣٠': ' ونص'};
final _days = RegExp(r'(^|\s)(و?)([^\s،:]+)–([^\s،:]+)');
final _range = RegExp(
  '(^|\\s)(و?)$_time(?: $_part)? – $_time(?: $_part)?(?=[\\s،.]|\$)',
);
final _clockRe = RegExp('$_time $_part(?=[\\s،.]|\$)');

String _clock(String hour, String? minutes, String? part) {
  final h = int.parse(
    hour.split('').map((d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).join(),
  );
  final said = switch (part) {
    'ص' => h < 6 ? 'الفجر' : 'الصبح',
    'م' =>
      h == 12 || h < 3
          ? 'الظهر'
          : h < 6
          ? 'العصر'
          : h == 6
          ? 'المغرب'
          : 'بالليل',
    _ => part,
  };
  final past = minutes == null ? '' : _past[minutes] ?? ' و$minutes دقيقة';
  return '$hour$past${said == null ? '' : ' $said'}';
}

/// «السبت–الخميس ٩ ص – ١ م» → «من السبت لين الخميس من ٩ الصبح لين ١ الظهر»
/// (`sayTimes` on the web).
String sayTimes(String text) => text
    .replaceAllMapped(_days, (m) => '${m[1]}${m[2]}من ${m[3]} لين ${m[4]}')
    .replaceAllMapped(
      _range,
      (m) =>
          '${m[1]}${m[2]}من ${_clock(m[3]!, m[4], m[5] ?? m[8])} لين ${_clock(m[6]!, m[7], m[8])}',
    )
    .replaceAllMapped(_clockRe, (m) => _clock(m[1]!, m[2], m[3]))
    .replaceAll(' – ', ' لين ');
