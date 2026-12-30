/// Port of `src/lib/salem-suggest.ts` — سالم's typing help: suggestions while
/// typing (S1), «قصدك:» on a near miss (S2), the buttons under an answer
/// (S3), the starters for the hour (S4), and the «يدوّر عن…» line in his
/// typing bubble (T3). The web file carries the reasons.
///
/// Every offer is checked by [finds], which reads a message the way the
/// chat's own `_answerLocally` does (salem_screen.dart) and returns the cards
/// it would show: a chip that shows nothing, or a button that leaves the list
/// as it is, is never drawn. Nothing here fetches, stores or sends.
///
/// Replayed against the web's own outputs in `test/salem_followup_test.dart`
/// (the `suggest` block of `search_parity.json`), so the app offers exactly
/// what the site offers — including where the sort must be stable, which
/// Dart's `List.sort` is not.
library;

import 'answer_order.dart'
    show AnswerClock, answerFactor, answerOrder, readAsks;
import 'categories.g.dart' show kCategories;
import 'find_moment.dart' show DayPart, dayPart;
import 'models.dart';
import 'salem_followup.dart';
import 'search.dart'
    show SearchHit, SearchIndex, declitic, isTopicless, normalise, search, tokenize;
import 'search_data.g.dart' show kFiller, kSynonyms;
import 'voice_lines.dart' show isKuwaitNight, isSummerMonth;

/// Strings shown only by this help (the owner's wording, 9 December).
abstract final class SuggestCopy {
  static String working(String x) => 'يدوّر عن «$x»…';
  static const workingMore = 'يدوّر عن غيرها…';
  static String noMatchMeant(String w) => 'ما لقيت «$w». قصدك:';
}

String _n(String s) => normalise(s).trim();
final RegExp _al = RegExp('^(ال|لل|بال|وال)');
String _stripAl(String s) => s.replaceFirst(_al, '');
final RegExp _latinRe = RegExp('[a-z]', caseSensitive: false);
bool _isLatin(String s) => _latinRe.hasMatch(s);
final RegExp _space = RegExp(r'\s+');

List<String> _split(String s) {
  final t = s.trim();
  return t.isEmpty ? [''] : t.split(_space);
}

/// JavaScript's `Array#sort` is stable; Dart's is not, and two suggestions
/// of one rank must keep the order the web gives them.
void _stableSort<T>(List<T> list, int Function(T, T) cmp) {
  final indexed = [for (var i = 0; i < list.length; i++) (i, list[i])];
  indexed.sort((a, b) {
    final c = cmp(a.$2, b.$2);
    return c != 0 ? c : a.$1 - b.$1;
  });
  for (var i = 0; i < list.length; i++) {
    list[i] = indexed[i].$2;
  }
}

class _Entry {
  final String show;
  final String kind; // kind | area | place
  final List<String> keys;
  final double prior;
  final String? slug;
  final bool latin;
  const _Entry(
    this.show,
    this.kind,
    this.keys,
    this.prior, {
    this.slug,
    this.latin = false,
  });
}

class _Lex {
  final List<_Entry> entries;
  final Set<String> vocab;
  final Map<String, String> spell;
  const _Lex(this.entries, this.vocab, this.spell);
}

/// One catalogue, read once.
class Guide {
  final SearchIndex index;
  final List<Place> places;
  final Map<String, String> areas;
  final Map<String, Place> bySlug;
  final _Lex _lex;
  Guide(this.index, this.places)
    : areas = areaIndex(places),
      bySlug = {for (final p in places) p.slug: p},
      _lex = _buildLex(places);
}

/* ---------- finds: what the chat would put on screen ---------- */

List<SearchHit> _hits(String q, Guide g, AnswerClock clock) => [
  for (final h in answerOrder(
    q,
    search(q, g.index, limit: 40),
    g.index,
    g.places,
    clock,
  ).hits)
    if (h.doc.kind == 'place' &&
        g.bySlug.containsKey(h.doc.id.replaceFirst('place:', '')))
      h,
];

List<String> _rank(String q, Guide g, AnswerClock clock) => [
  for (final h in _hits(q, g, clock)) h.doc.id.replaceFirst('place:', ''),
];

typedef _Read = ({FollowUpKind kind, List<String> shown, int found});

/// The slugs the chat would show if [text] were sent now. Empty = nothing.
List<String> finds(String text, ChatContext? ctx, Guide g, AnswerClock clock) =>
    _read(text, ctx, g, clock).shown;

_Read _read(String text, ChatContext? ctx, Guide g, AnswerClock clock) {
  final screen = ctx == null
      ? null
      : onScreenIndex([for (final s in ctx.shown) ?g.bySlug[s]]);
  final intent = readFollowUp(text, ctx, null, g.areas, screen);
  var shown = <String>[];
  var found = 0;
  if (ctx != null && intent.kind == FollowUpKind.more) {
    shown = nextPlaces(ctx);
    found = ctx.ranked.length;
  } else if (ctx != null &&
      intent.kind == FollowUpKind.refine &&
      intent.area != null) {
    final there = [
      for (final s in ctx.wide ?? ctx.ranked)
        if (g.bySlug[s]?.areaAr == intent.area) s,
    ];
    shown = there.take(8).toList();
    found = there.length;
  } else if (ctx != null && intent.kind == FollowUpKind.refine) {
    // As the chat shows it: what fits the narrowing first (`fitFirst`).
    final hits = _hits(intent.query!, g, clock);
    final tokensOf = {
      for (final h in hits) h.doc.id.replaceFirst('place:', ''): h.tokens,
    };
    final within = withinAnswer([...tokensOf.keys], ctx);
    if (within.isNotEmpty) {
      shown = fitFirst(within.take(8).toList(), intent.added!, (s) {
        final p = g.bySlug[s]!;
        return (
          priceLevel: p.priceLevel,
          setting: p.setting,
          tokens: tokensOf[s] ?? const <String>[],
        );
      }, intent.query).slugs;
    }
    found = within.length;
  } else if (intent.kind == FollowUpKind.newQuestion ||
      intent.kind == FollowUpKind.refine) {
    final ranked = _rank(intent.query ?? text, g, clock);
    shown = ranked.take(8).toList();
    found = ranked.length;
  }
  return (kind: intent.kind, shown: shown, found: found);
}

/* ---------- T3: «يدوّر عن X…» ---------- */

final Set<String> _fillerSet = {
  ...kFiller.map(_n),
  ...const ['هلا', 'مرحبا', 'السلام', 'عليكم', 'لو', 'سمحت', 'يعني', 'طيب'],
};
final RegExp _punct = RegExp('[،,.!?؟]');

/// The topic of a query: greetings and filler off both ends.
String askedFor(String query) {
  final w = query
      .replaceAll(_punct, ' ')
      .trim()
      .split(_space)
      .where((s) => s.isNotEmpty)
      .toList();
  while (w.isNotEmpty && _fillerSet.contains(_n(w.first))) {
    w.removeAt(0);
  }
  while (w.isNotEmpty && _fillerSet.contains(_n(w.last))) {
    w.removeLast();
  }
  return w.join(' ');
}

/// The words for his typing bubble, or '' for a message that is not a search.
String workingLine(FollowUp intent) {
  if (intent.kind == FollowUpKind.more) return SuggestCopy.workingMore;
  if (intent.kind != FollowUpKind.newQuestion &&
      intent.kind != FollowUpKind.refine) {
    return '';
  }
  final x = askedFor(intent.query ?? '');
  return x.isEmpty ? '' : SuggestCopy.working(x);
}

/* ---------- S1: suggestions while typing ---------- */

const _kinds = [
  'مطعم', 'قهوة', 'سوق', 'مول', 'متحف', 'حديقة', 'بحر', 'شاطئ', 'عشا', //
  'غدا', 'فطور', 'كافيه', 'برجر', 'سمك', 'شاي', 'كرك', 'تراث',
];
const _kindPrior = {
  'مطعم': 131, 'قهوة': 85, 'سوق': 44, 'مول': 37, 'متحف': 31, //
  'حديقة': 30, 'بحر': 27, 'عشا': 12, 'كافيه': 9, 'شاطئ': 8,
};
const _latinMap = {
  'kahwa': 'قهوة', 'gahwa': 'قهوة', 'coffee': 'قهوة', 'cafe': 'كافيه', //
  'ba7ar': 'بحر', 'bahar': 'بحر', 'beach': 'شاطئ', 'sea': 'بحر',
  'mat3am': 'مطعم', 'restaurant': 'مطعم', 'food': 'مطعم', 'mall': 'مول',
  'souq': 'سوق', 'souk': 'سوق', 'museum': 'متحف', 'park': 'حديقة',
  'dinner': 'عشا', 'lunch': 'غدا', 'breakfast': 'فطور', 'burger': 'برجر',
  'fish': 'سمك',
};
final RegExp _nameSplit = RegExp(r'[\s-]+');

_Lex _buildLex(List<Place> places) {
  final entries = <_Entry>[];
  for (final k in _kinds) {
    entries.add(_Entry(k, 'kind', [_n(k)], (_kindPrior[k] ?? 3).toDouble()));
  }
  for (final a in {for (final p in places) p.areaAr}) {
    entries.add(_Entry(a, 'area', [_n(a), _stripAl(_n(a))], 5));
  }
  for (final p in places) {
    final keys = [_n(p.nameAr), _stripAl(_n(p.nameAr))];
    if (p.name.isNotEmpty) {
      final low = p.name.toLowerCase();
      keys
        ..add(low)
        ..addAll(
          low.split(_nameSplit).where((w) => w.length > 2 && w != 'the'),
        );
    }
    entries.add(_Entry(p.nameAr, 'place', keys, 4, slug: p.slug));
  }
  _latinMap.forEach((lat, ar) {
    entries.add(
      _Entry(ar, 'kind', [lat], (_kindPrior[ar] ?? 3) + 1.0, latin: true),
    );
  });
  final vocab = <String>{};
  final spell = <String, String>{};
  void add(String orig) {
    for (final w in orig.split(_space)) {
      final f = _stripAl(_n(w));
      if (f.length < 2) continue;
      vocab.add(f);
      spell.putIfAbsent(f, () => w.replaceFirst(RegExp('^ال'), ''));
    }
  }

  for (final p in places) {
    add(p.nameAr);
    add(p.areaAr);
  }
  for (final c in kCategories) {
    add(c.ar);
  }
  for (final k in [..._kinds, ...kSynonyms.keys]) {
    add(k);
  }
  for (final k in kSynonyms.keys) {
    for (final t in tokenize(k)) {
      for (final d in declitic(t)) {
        vocab.add(_stripAl(d));
      }
    }
  }
  return _Lex(entries, vocab, spell);
}

final Set<String> _lone = {
  ...const [
    'ابي', 'ابغي', 'ودي', 'وين', 'شي', 'مكان', 'مو', 'ما', 'شنو', 'وش', //
    'في', 'فيه', 'عطني', 'ممكن', 'الحين', 'اليوم', 'هلا',
  ],
  ...kFiller.map(_n),
};
const _replies = [
  'أرخص',
  'داخلي',
  'برا',
  'أهدى',
  'على البحر',
  'للعيال',
  'غيره',
];

/// A chip: what it says, and what tapping it sends.
typedef Suggestion = ({String label, String send});

String _areaLabel(String a) => 'ب$a';

class _Cand {
  final String show;
  final String send;
  final double rank;
  final bool reply;
  final String? slug;
  const _Cand(this.show, this.send, this.rank, {this.reply = false, this.slug});
}

/// Up to three things the typist may be heading for, each one checked to answer.
List<Suggestion> suggest(
  String draft,
  ChatContext? ctx,
  Guide g,
  AnswerClock clock,
) {
  final raw = draft.trim();
  if (raw.length < 2 || isTopicless(raw)) return const [];
  final words = _split(raw);
  final last = words.last;
  final content = words.where((w) => !_lone.contains(_n(w))).toList();
  if (content.length > 3 || content.isEmpty) return const [];
  final pre = _isLatin(last) ? last.toLowerCase() : _n(last);
  if (pre.length < (_isLatin(pre) ? 3 : 2) || _lone.contains(pre)) {
    return const [];
  }
  final pre2 = _isLatin(pre) ? pre : _stripAl(pre);
  if (pre2.length < 2) return const [];
  final out = <_Cand>[];
  final onScreen = ctx != null && ctx.shown.isNotEmpty;
  if (onScreen && words.length == 1) {
    for (final r in _replies) {
      if (_n(r).startsWith(pre) || _stripAl(_n(r)).startsWith(pre2)) {
        out.add(_Cand(r, r, 1000, reply: true));
      }
    }
  }
  if (onScreen && pre.startsWith('ب') && pre.length <= 3) {
    final areas = <String>{
      for (final s in ctx.ranked)
        if (g.bySlug[s]?.areaAr case final a? when a.isNotEmpty) a,
    };
    for (final a in areas) {
      if ('ب${_stripAl(_n(a))}'.startsWith(pre) ||
          'ب${_n(a)}'.startsWith(pre)) {
        out.add(_Cand(_areaLabel(a), _areaLabel(a), 900, reply: true));
      }
    }
  }
  // A multi-word draft is the head of a name or nothing of the kind.
  var headOnly = false;
  if (words.length > 1) {
    final whole = _n(content.join(' '));
    for (final e in g._lex.entries) {
      if (e.kind != 'kind' &&
          whole.length >= 4 &&
          (e.keys[0].startsWith(whole) ||
              (e.keys.length > 1 && e.keys[1].startsWith(_stripAl(whole))))) {
        headOnly = true;
        out.add(_Cand(e.show, e.show, 2000 + e.prior, slug: e.slug));
      }
    }
  }
  if (!headOnly) {
    final before = [
      for (final w in content.take(content.length - 1)) _stripAl(_n(w)),
    ];
    for (final e in g._lex.entries) {
      if (_isLatin(pre) ? !e.latin && e.kind != 'place' : e.latin) continue;
      // A name matches by its head only.
      String? hit;
      for (final k in e.keys) {
        if (k.startsWith(pre) || k.startsWith(pre2)) {
          hit = k;
          break;
        }
      }
      if (hit == null) continue;
      if (e.kind != 'kind' && before.any((w) => !_n(e.show).contains(w))) {
        continue;
      }
      final send = e.kind == 'kind'
          ? [...content.take(content.length - 1), e.show].join(' ')
          : e.show;
      final whole = hit == pre || hit == pre2;
      out.add(
        _Cand(
          e.show,
          send,
          (e.kind == 'kind' ? 2 * e.prior : 100 + e.prior) -
              hit.length * 0.1 -
              (whole ? 50 : 0),
          slug: e.slug,
        ),
      );
    }
  }
  _stableSort(out, (a, b) => (b.rank - a.rank).sign.toInt());
  final seen = <String>{};
  final keep = <Suggestion>[];
  for (final c in out) {
    if (seen.contains(c.show) || _n(c.show) == _n(raw)) continue;
    seen.add(c.show);
    final a = _read(c.send, c.reply ? ctx : null, g, clock);
    if (a.shown.isEmpty) continue;
    if (c.slug != null && a.shown.first != c.slug) continue;
    if (c.reply &&
        (a.kind == FollowUpKind.newQuestion ||
            (a.shown.join(',') == ctx!.shown.join(',') &&
                a.found >= ctx.ranked.length))) {
      continue;
    }
    keep.add((label: c.show, send: c.send));
    if (keep.length == 3) break;
  }
  return keep;
}

/* ---------- S2: «ما لقيت «X». قصدك:» ---------- */

const _sound = [
  ('چ', 'ك'), ('ج', 'ك'), ('ج', 'ق'), ('ي', 'ج'), ('ت', 'ث'), //
  ('ق', 'ج'), ('g', 'q'), ('k', 'q'), ('oo', 'u'),
];
final Set<String> _stoplist = {
  for (final w in const [
    'شلون',
    'متي',
    'متى',
    'باجر',
    'صوب',
    'جهه',
    'عند',
    'يوم',
    'انا',
  ])
    _n(w),
};
final RegExp _doubled = RegExp(r'(.)\1+');

List<String> _variants(String tok) {
  final v = <String>{};
  final collapsed = tok.replaceAllMapped(_doubled, (m) => m[1]!);
  if (collapsed != tok) v.add(collapsed);
  for (final base in [tok, collapsed]) {
    for (final (a, b) in _sound) {
      var i = base.indexOf(a);
      while (i >= 0) {
        v.add(base.substring(0, i) + b + base.substring(i + a.length));
        i = base.indexOf(a, i + 1);
      }
    }
  }
  for (final head in const ['وين', 'ابي']) {
    if (tok.startsWith(head) && tok.length > head.length + 2) {
      v.add('$head ${tok.substring(head.length)}');
    }
  }
  return v.toList();
}

/// A correction: the word shown on the button, the message it sends, and
/// his line.
typedef Meant = ({String word, String fixed, String line});

/// One correction that answers, on a miss; null when there is none. Labels
/// use the catalogue's spelling.
Meant? meant(String message, ChatContext? ctx, Guide g, AnswerClock clock) {
  final words = _split(message);
  final vocab = g._lex.vocab;
  final spell = g._lex.spell;
  for (var i = 0; i < words.length; i++) {
    final w = words[i];
    final tok = _isLatin(w) ? w.toLowerCase() : _n(w);
    if (tok.length < 3 ||
        _stoplist.contains(tok) ||
        vocab.contains(_stripAl(tok))) {
      continue;
    }
    for (final v in _variants(tok)) {
      final parts = v.split(' ');
      final ok = parts.every(
        (p) =>
            (vocab.contains(_stripAl(p)) &&
                _stripAl(p).length >= 3 &&
                !_lone.contains(p)) ||
            (parts.length > 1 && _lone.contains(p)),
      );
      if (!ok) continue;
      final shown = parts
          .map(
            (p) => spell.containsKey(_stripAl(p))
                ? '${p.startsWith('ال') ? 'ال' : ''}${spell[_stripAl(p)]}'
                : _latinMap[p] ?? p,
          )
          .join(' ');
      final fixed = [...words.take(i), shown, ...words.skip(i + 1)].join(' ');
      if (finds(fixed, ctx, g, clock).isNotEmpty) {
        return (word: shown, fixed: fixed, line: SuggestCopy.noMatchMeant(w));
      }
    }
  }
  return null;
}

/* ---------- S3: buttons that change the answer ---------- */

const _buttons = ['أرخص', 'على البحر', 'برا', 'أهدى', 'للعيال'];

/// At most three buttons that change the list, then «غيره» or «وين بالضبط؟».
List<String> buttonsFor(ChatContext ctx, Guide g, AnswerClock clock) {
  final asked = <String>{
    for (final t in tokenize(ctx.query)) ...[t, _stripAl(t), ...declitic(t)],
  };
  final summerDay = isSummerMonth(clock.month) && !isKuwaitNight(clock.hour);
  final counts = <String, int>{};
  for (final s in ctx.ranked) {
    final a = g.bySlug[s]?.areaAr;
    if (a != null && a.isNotEmpty) counts[a] = (counts[a] ?? 0) + 1;
  }
  final ranked = counts.entries
      .where((e) => e.value < ctx.ranked.length)
      .toList();
  _stableSort(ranked, (a, b) => b.value - a.value);
  final areas = ranked.map((e) => e.key).toList();
  // Kuwait City led most rows in the prototype: offered only when nothing else is.
  final area = areas.firstWhere(
    (a) => a != 'مدينة الكويت',
    orElse: () => areas.isEmpty ? '' : areas.first,
  );
  final pool = [
    if (summerDay) 'داخلي',
    _buttons.first,
    if (area.isNotEmpty) _areaLabel(area),
    ..._buttons.skip(1),
  ];
  final out = <String>[];
  for (final b in pool) {
    if (out.length >= 3) break;
    if (tokenize(b).any(
      (t) =>
          asked.contains(t) ||
          asked.contains(_stripAl(t)) ||
          declitic(t).any(asked.contains),
    )) {
      continue;
    }
    final a = _read(b, ctx, g, clock);
    if (a.kind != FollowUpKind.refine || a.shown.isEmpty) continue;
    if (a.shown.join(',') != ctx.shown.join(',') ||
        a.found < ctx.ranked.length) {
      out.add(b);
    }
  }
  out.add(nextPlaces(ctx).isNotEmpty ? 'غيره' : 'وين بالضبط؟');
  return out;
}

/* ---------- S4: starters for the hour and season ---------- */

const _pool = {
  DayPart.morning: (
    rest: ['ريوق', 'قهوة هادية', 'مشي على البحر', 'طلعة مع العيال'],
    summer: ['ريوق', 'قهوة هادية', 'مول مكيّف', 'طلعة مع العيال'],
  ),
  DayPart.noon: (
    rest: ['غدا', 'قهوة هادية', 'طلعة مع العيال', 'شي رخيص'],
    summer: ['غدا', 'مول مكيّف', 'قهوة هادية', 'شي رخيص'],
  ),
  DayPart.evening: (
    rest: ['قهوة هادية', 'عشا على البحر', 'طلعة مع العيال', 'شي رخيص'],
    summer: ['قهوة هادية', 'بحر عقب المغرب', 'طلعة مع العيال', 'شي رخيص'],
  ),
  DayPart.night: (
    rest: ['عشا', 'قهوة هادية', 'سهرة', 'شي رخيص'],
    summer: ['عشا', 'قهوة هادية', 'سهرة', 'شي رخيص'],
  ),
};
const _spare = ['قهوة هادية', 'شي رخيص', 'مطعم', 'مول', 'طلعة مع العيال'];

/// Up to four starters that each find at least three places and do not lead
/// with one the hour penalises.
List<String> startersFor(Guide g, AnswerClock clock) {
  final p = _pool[dayPart(clock.hour)]!;
  final pool = isSummerMonth(clock.month) ? p.summer : p.rest;
  final out = <String>[];
  for (final s in [...pool, ..._spare]) {
    if (out.length == 4 || out.contains(s)) continue;
    final a = _read(s, null, g, clock);
    if (a.found < 3) continue;
    final top = g.bySlug[a.shown.first];
    if (top == null || answerFactor(top, readAsks(s), clock) < 1) continue;
    out.add(s);
  }
  return out;
}
