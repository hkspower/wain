/// Port of `src/lib/salem-followup.ts` — what a short reply to سالم means, the
/// chat's memory in the free build. The web file carries the reasons; in
/// short, a message is read against the last answer first:
///
///  - «أرخص», «داخلي», «للعيال» narrow it (the words are added to the last
///    question and it is asked again — `answerOrder` knows what they mean —
///    and the answer stays inside the places the last one found,
///    [withinAnswer]);
///  - an area name, «السالمية», «بحولي», narrows it to that area;
///  - «غيره», «شي ثاني» shows the next places of the same answer;
///  - «الثاني», «رقم ٣», «أحسن واحد» picks one of the places on screen, and
///    «وين الثاني؟» says where it is;
///  - «وين بالضبط؟» answers where, for the place being pointed at;
///  - «نظيف؟», «عندهم برجر؟», «تاريخه» ask for nothing new and point at the
///    place: they are about it (23 December);
///  - anything else is a new question, and the memory starts again.
///
/// And a message that is not about places at all is not searched (8 October):
/// greetings, thanks, «مين أنت», «شنو تقدر تسوي», goodbyes and «تمام» are
/// [FollowUpKind.social], answered in words and never touching the memory; a
/// greeting in front of a question is taken off it and answered first
/// ([FollowUp.opener]); a follow-up with nothing to follow, or «قريب مني» from
/// a screen that does not know where you are, is [FollowUpKind.ask].
///
/// Words are folded with the search's own [normalise], exactly as the index
/// folds them, and the lists are the web's own (followup_data.g.dart).
/// Replayed against the web's readings in `test/salem_followup_test.dart` (the
/// `followups` block of `search_parity.json`).
library;

import 'answer_order.dart' show readAsks;
import 'answer_wants.dart' show asksFact, factAsked;
import 'followup_data.g.dart' as w;
import 'models.dart';
import 'search.dart'
    show fromLatin, isCounted, isTopicless, normalise, tokenize, variantsOf;
import 'search_data.g.dart' show kCompanyWords;
import 'social_act.dart';
import 'social_reader.dart';
import 'voice_lines.dart' show isKuwaitNight, isSummerMonth;

export 'social_act.dart' show SocialAct;

/// What the chat remembers about its last answer.
class ChatContext {
  /// The question that answer was for — refinements included.
  final String query;

  /// Every place that answer found, in its order (up to 40).
  final List<String> ranked;

  /// Those already put on screen, across «غيره» turns.
  final List<String> seen;

  /// The ones on screen in the latest turn.
  final List<String> shown;

  /// The list before an area cut it, kept while the answer stays in an area
  /// (`ChatContext.wide` on the web): «مطعم» → «السالمية» → «حولي» filtered
  /// the Salmiya list for Hawalli.
  final List<String>? wide;

  const ChatContext({
    required this.query,
    required this.ranked,
    required this.seen,
    required this.shown,
    this.wide,
  });
}

/// `count` («كم مكان فيه؟»), `beyond` (a position past the end of what is on
/// screen, [FollowUp.at]) and `reject` («مو هذي» — a «no» to the answer,
/// which stays) joined on 14 October; see the web file.
enum FollowUpKind {
  newQuestion,
  refine,
  more,
  pick,
  where,
  count,
  beyond,
  reject,
  social,
  ask,
}

/// What an [FollowUpKind.ask] asks for.
enum AskWhat { subject, area }

class FollowUp {
  final FollowUpKind kind;

  /// The question to ask, for [FollowUpKind.newQuestion] and
  /// [FollowUpKind.refine].
  final String? query;

  /// What a refinement added.
  final String? added;

  /// The catalogue area a refinement narrows to, as the catalogue spells it.
  final String? area;

  /// The place, for [FollowUpKind.pick] and [FollowUpKind.where].
  final String? slug;

  /// A [FollowUpKind.pick] asked as a price — «كم سعره؟». The catalogue holds
  /// a price band, not a price, and the answer says so.
  final bool price;

  /// A [FollowUpKind.pick] asking a fact the guide does not hold — its hours,
  /// a booking, parking (`about: "facts"` on the web).
  final bool facts;

  /// Which fact that is, in the data's own words (`what` on the web), for the
  /// day the guide holds it: «متى يفتح؟» is `hours`.
  final String? fact;

  /// …or what was asked of the place that nothing here says («فيه شيشة»),
  /// as it stands after «ما أدري إذا»; empty when it cannot stand there.
  final String? asked;

  /// A [FollowUpKind.count] of the whole guide («كم مكان عندكم بالكل؟»).
  final bool all;

  /// The position asked for, counted from one, for [FollowUpKind.beyond].
  final int? at;

  /// What was said, for [FollowUpKind.social].
  final SocialAct? act;

  /// What is asked back, for [FollowUpKind.ask].
  final AskWhat? what;

  /// A greeting said in front of the message — one of [kOpeners] — answered
  /// before the answer.
  final SocialAct? opener;

  const FollowUp._(
    this.kind, {
    this.query,
    this.added,
    this.area,
    this.slug,
    this.price = false,
    this.facts = false,
    this.fact,
    this.asked,
    this.all = false,
    this.at,
    this.act,
    this.what,
    this.opener,
  });

  FollowUp _withOpener(SocialAct? o) => FollowUp._(
    kind,
    query: query,
    added: added,
    area: area,
    slug: slug,
    price: price,
    facts: facts,
    fact: fact,
    asked: asked,
    all: all,
    at: at,
    act: act,
    what: what,
    opener: o,
  );

  /// The web's `kind` string, for the parity fixtures.
  String get wire => kind == FollowUpKind.newQuestion ? 'new' : kind.name;
}

final RegExp _space = RegExp(r'\s+');

/// The longest reply that is read as a follow-up rather than a question.
const int _short = 4;

/// The question a «وبعدين؟» asks: where to go now.
const String _goOut = 'وين نروح';

// The words the rules below name one by one, folded as the lists are.
final String _raqm = normalise('رقم');
final String _these = normalise('هذول');
final String _whereAlone = normalise('وين');
final String _ma = normalise('ما');
final String _secondAnother = normalise('ثاني');
final String _second = normalise('الثاني');
final String _one = normalise('واحد');
final String _otherThan = normalise('غير');
final String _cheaper = normalise('ارخص');
final String _after = normalise('بعد');
final String _inside = normalise('داخلي');
final String _place = normalise('مكان');
final Set<String> _company = {for (final x in kCompanyWords) normalise(x)};

final RegExp _whether = RegExp(r'^هل\s+');
final RegExp _marksAtEnd = RegExp(r'[\s\p{P}]+$', unicode: true);
final RegExp _notHis = RegExp('[a-z]|^[أان]قدر', caseSensitive: false);

/// A line for the patterns: a space at each end, so a word is whole.
String _line(Iterable<String> words) => ' ${words.join(' ')} ';

String _bareWord(String x) =>
    x.startsWith('ال') && x.length > 3 ? x.substring(2) : x;

bool _known(String x) =>
    w.filler.contains(x) ||
    w.more.contains(x) ||
    w.where.contains(x) ||
    w.refiners.contains(x) ||
    w.ordinals.containsKey(x) ||
    w.last.contains(x) ||
    w.best.contains(x) ||
    w.price.contains(x) ||
    w.near.contains(x) ||
    w.countAsk.contains(x) ||
    w.countNoun.contains(x) ||
    w.wrong.contains(x) ||
    w.notThis.contains(x) ||
    w.next.contains(x) ||
    w.prev.contains(x) ||
    asksFact(x) ||
    w.factFiller.contains(x) ||
    w.then.contains(x) ||
    w.nearIt.contains(x) ||
    w.constrain.contains(x) ||
    w.complaint.contains(x) ||
    w.far.contains(x) ||
    w.fit.contains(x) ||
    w.judged.contains(x) ||
    w.outsideBad.contains(x);

final RegExp _thesePlaces = RegExp(
  r'^هال(?:اماكن|مكان|محلات|محل|مطاعم|مطعم|نوع|انواع|اشياء|شي)$',
);

/// A folded word as the lists spell it: itself when known, its alias, the
/// known word under one clitic, or a word on a Latin keyboard by its sound
/// (`canon` on the web).
String _canon(String x) {
  if (_known(x)) return x;
  final alias = w.alias[x];
  if (alias != null) return alias;
  // «غير هالأماكن», «مو هالنوع»: these.
  if (_thesePlaces.hasMatch(x)) return _these;
  // «عندج», «رايج»: the «ج» said for «ك».
  if (x.length > 1 && x.endsWith('ج')) {
    final toHim = '${x.substring(0, x.length - 1)}ك';
    if (_known(toHim)) return toHim;
  }
  for (final p in w.clitics) {
    if (x.length - p.length < 2 || !x.startsWith(p)) continue;
    final bare = x.substring(p.length);
    // «بالثاني» is the second one, and «ثاني» another.
    if (const {'بال', 'وال', 'لل'}.contains(p) &&
        w.ordinals.containsKey('ال$bare')) {
      return 'ال$bare';
    }
    if (_known(bare)) return bare;
    final a = w.alias[bare];
    if (a != null) return a;
  }
  return fromLatin(x);
}

/// «رقم اثنين» is «رقم ٢»; «ثاني واحد» is the second one (`positions`).
List<String> _positions(List<String> ws) => [
  for (var k = 0; k < ws.length; k++)
    k > 0 && ws[k - 1] == _raqm && w.cardinal.containsKey(ws[k])
        ? w.cardinal[ws[k]]!
        : ws[k] == _secondAnother && k + 1 < ws.length && ws[k + 1] == _one
        ? _second
        : ws[k],
];

/// The words of a message, folded, each as the lists spell it.
List<String> _words(String message) =>
    splitWords(normalise(message)).map(_canon).toList();

final RegExp _youDo = RegExp(r'^ت\S{2,}ين$');

/// A word around a reply that says nothing of its own: «تعرفين», «الحين».
bool _small(String x) =>
    w.filler.contains(x) ||
    w.factFiller.contains(x) ||
    w.where.contains(x) ||
    w.ordinals.containsKey(x) ||
    w.ordinalFiller.contains(x) ||
    _youDo.hasMatch(x) ||
    w.it.hasMatch(' $x ');

final RegExp _orWord = RegExp(r'^(?:ولا|او)$');

/// What the negators in a short reply do (`readNegation` on the web): none,
/// kept («مو غالي»), a «no» to the answer, or the opposite narrowing asked
/// for, as [words]. [topic]: the words of the answer's own question.
({String kind, List<String> words}) _readNegation(
  List<String> words,
  Set<String> topic,
) {
  const none = (kind: 'none', words: <String>[]);
  if (!words.any(w.negatorsChat.contains)) return none;
  bool says(String x) =>
      !w.filler.contains(x) &&
      !w.want.contains(x) &&
      !w.negatorsChat.contains(x) &&
      !_orWord.hasMatch(x);
  final out = <String>[];
  var swapped = false;
  for (var k = 0; k < words.length; k++) {
    final x = words[k];
    if (!w.negatorsChat.contains(x)) {
      out.add(x);
      continue;
    }
    var n = k + 1;
    while (n < words.length &&
        !w.notThis.contains(words[n]) &&
        !says(words[n])) {
      n++;
    }
    final next = n < words.length ? words[n] : null;
    if (next != null && w.dear.contains(next)) {
      out.add(x);
      continue;
    }
    final opposite = next == null ? null : w.opposite[next];
    if (opposite != null) {
      out.add(opposite);
      swapped = true;
      k = n;
      continue;
    }
    // A «no»: only when nothing after it asks for something else, and nothing
    // but the answer's own topic was asked for before it.
    final after = words
        .skip(n + 1)
        .where((y) => says(y) && !w.notThis.contains(y));
    final before = out.where(
      (y) => says(y) && !_known(y) && !topic.contains(_bareWord(y)),
    );
    return after.isEmpty && before.isEmpty
        ? (kind: 'reject', words: <String>[])
        : none;
  }
  return swapped
      ? (kind: 'swap', words: out)
      : (kind: 'keep', words: <String>[]);
}

final RegExp _gluedParticle = RegExp(r'^(?:وبال|بال|لل|وال|و|ب|ل)(.+)$');

/// A catalogue area named by the whole of [core] — «السالمية», «بحولي»,
/// «صوب السالمية», «الراي», «salmiya» — as the catalogue spells it, or null.
String? _areaNamed(List<String> core, Map<String, String>? areas) {
  if (areas == null || core.isEmpty) return null;
  final said = w.areaLead.contains(core[0]) && core.length > 1
      ? core.sublist(1)
      : core;
  if (said.length > 3) return null;
  final joined = said.map((x) => w.areaAlias[x] ?? x).join(' ');
  final tries = [joined];
  // «بالسالمية», «لحولي», «وحولي» — a particle glued to the first word.
  final m = _gluedParticle.firstMatch(joined);
  if (m != null) tries.addAll([m[1]!, 'ال${m[1]}']);
  // «سالمية» for «السالمية», «الشرق» for «شرق».
  tries.add('ال$joined');
  if (joined.startsWith('ال')) tries.add(joined.substring(2));
  for (final t in tries) {
    final hit = areas[w.areaAlias[t] ?? t];
    if (hit != null) return hit;
  }
  return null;
}

final RegExp _alPrefix = RegExp('^al[ -]');

/// The words that are only a place's name, from the rows the areas came from:
/// «المركز العلمي فيه أكل؟» under restaurants asks about none of them (`NAMES`
/// on the web).
final Expando<Set<String>> _names = Expando();

/// The catalogue's areas, folded → as written, for [readFollowUp]. A [Place]
/// row carries its English name, which is read too (`areaIndex` on the web).
Map<String, String> areaIndex(Iterable<Object> rows) {
  final map = <String, String>{};
  final names = <String>{};
  _names[map] = names;
  bool saysMore(String x) =>
      _known(x) || w.kinds.contains(x) || w.notAName.contains(x);
  for (final row in rows) {
    if (row is Place) {
      for (final n in splitWords(normalise(row.nameAr)).map(_bareWord)) {
        if (!saysMore(n) && !saysMore('ال$n')) names.add(n);
      }
    }
    final ar = row is Place ? row.areaAr : row as String;
    map[splitWords(normalise(ar)).join(' ')] = ar;
    if (row is Place && row.area.isNotEmpty) {
      final en = splitWords(normalise(row.area)).join(' ');
      map.putIfAbsent(en, () => ar);
      map.putIfAbsent(en.replaceFirst(_alPrefix, ''), () => ar);
    }
  }
  return map;
}

/// What the chat knows of a place its answer found: its name's words (without
/// «ال»), its area, and the words the guide says it with — «عندهم برجر؟»
/// narrows only when one of them has a burger (`OnScreen` on the web).
typedef Shown = ({List<String> name, String area, Set<String> says});
typedef OnScreen = Map<String, Shown>;

/// Read once per place: the typing help asks for every offer, at every key.
final Expando<_ShownRow> _rows = Expando();

class _ShownRow {
  final Shown row;
  const _ShownRow(this.row);
}

Shown _shownRow(Place p) => (_rows[p] ??= _ShownRow((
  name: splitWords(normalise(p.nameAr)).map(_bareWord).toList(),
  area: p.areaAr,
  says: tokenize(
    [
      ...p.tagsAr,
      ...p.highlightsAr,
      p.descriptionAr,
      if (p.shisha == true) 'شيشة',
    ].join(' '),
  ).toSet(),
))).row;

OnScreen onScreenIndex(Iterable<Place> rows) => {
  for (final p in rows) p.slug: _shownRow(p),
};

/// The places the last answer found — on screen first, then the rest — as
/// [readFollowUp] knows them (`screenOf` on the web).
OnScreen? screenOf(ChatContext? ctx, Place? Function(String) bySlug) =>
    ctx == null
    ? null
    : onScreenIndex([
        for (final s in {...ctx.shown, ...ctx.ranked}) ?bySlug(s),
      ]);

/// [query] with the units that say [drop] — or a catalogue area — taken out.
String _withoutWords(
  String query,
  bool Function(String) drop, [
  Map<String, String>? areas,
]) {
  final units = query.split(_space).where((u) => u.isNotEmpty).toList();
  final out = <String>[];
  for (var k = 0; k < units.length; k++) {
    if (areas != null &&
        k + 1 < units.length &&
        _areaNamed([..._words(units[k]), ..._words(units[k + 1])], areas) !=
            null) {
      k++;
      continue;
    }
    final ws = _words(units[k]);
    if (ws.isNotEmpty &&
        (ws.every(drop) || (areas != null && _areaNamed(ws, areas) != null))) {
      continue;
    }
    out.add(units[k]);
  }
  return out.join(' ');
}

String _replacingAsks(
  String query,
  List<String> added, [
  Map<String, String>? areas,
]) {
  final opposed = <String>{};
  for (final (a, b) in w.askGroups) {
    if (added.any(a.contains)) opposed.addAll(b);
    if (added.any(b.contains)) opposed.addAll(a);
  }
  for (final part in w.parts) {
    if (added.any(part.contains)) {
      for (final o in w.parts) {
        if (!identical(o, part)) opposed.addAll(o);
      }
    }
  }
  return opposed.isNotEmpty || areas != null
      ? _withoutWords(query, opposed.contains, areas)
      : query;
}

final RegExp _orNot = RegExp(
  r'\s+(?:ولا|أو|او)\s+لا[\s\p{P}]*$',
  unicode: true,
);
final RegExp _particle = RegExp('^(?:[وبل]|لل)(?=.{4})');
final RegExp _pronoun = RegExp(r'^(?:هو|هي)$');
final RegExp _plate = RegExp(
  r'^(?:ال|)(?:اكل|عشا|غدا|ريوق|فطور|قهوه|وجبه|طبق|كوب|جلسه)$',
);
final RegExp _likeIt = RegExp(' (?:مثل|نفس|بس) ');
final RegExp _sameArea = RegExp(' (?:ب|)نفس المنطقه ');
final RegExp _somewhere = RegExp(r'^(?:مكان|اماكن|محل|واحد|شي)$');
final RegExp _anyOf = RegExp(r'^(?:اي|احد)$');
final RegExp _theirs = RegExp('عند|have');
final RegExp _inThere = RegExp(r'\S في ');

FollowUp readFollowUp(
  String message,
  ChatContext? ctx, [
  String? active,
  Map<String, String>? areas,
  OnScreen? screen,
]) {
  // «فاتح ولا لا؟» asks; its «لا» is no «no».
  final text = message.trim().replaceFirst(_orNot, '');
  final parsed = wordsOf(text);
  final all = parsed.words;
  final units = parsed.units;
  if (all.isEmpty) {
    // «؟», «👍» — punctuation or an emoji: a nod, never a search, and never
    // a hello (it was «هلا والله!» with nothing on screen).
    return text.isNotEmpty
        ? const FollowUp._(FollowUpKind.social, act: SocialAct.ok)
        : FollowUp._(FollowUpKind.newQuestion, query: text);
  }

  // What is said to a person, at the front and the back. Every act is noted;
  // only greetings, thanks and «تمام» are taken off a message that goes on to
  // say something else.
  final typed = [for (final x in all) x.w];
  final whole = wholeAct(typed);
  if (whole != null) return FollowUp._(FollowUpKind.social, act: whole);
  final shown = ctx?.shown ?? const <String>[];
  final onScreen = shown.isNotEmpty;
  if (w.same.hasMatch(_line(typed))) {
    return onScreen
        ? const FollowUp._(FollowUpKind.more)
        : const FollowUp._(FollowUpKind.ask, what: AskWhat.subject);
  }
  final frame = socialFrame(typed);
  final lead = frame.lead;
  final trail = frame.trail;
  var i = frame.i;
  var j = frame.j;

  // All of it is said to a person: answer that, and read nothing else. Unless
  // it asks: «حلو؟», «زين؟» under an answer is whether the place is.
  final asks = w.question.hasMatch(message);
  if (i >= j && onScreen && asks && w.judged.contains(typed.last)) {
    i = 0;
    j = typed.length;
  }
  if (i >= j) {
    final a = socialAct([...lead, ...trail]);
    return FollowUp._(FollowUpKind.social, act: a.act, opener: a.opener);
  }
  // A greeting in front of a question is answered first; a «who» or a goodbye
  // in front of one is not a greeting, and the message is read whole. A «لا»
  // in front is the «no» said before what is wanted instead — «لا، أبي مطعم»
  // — so it is taken off too and the rest is read.
  if (!peelable([
    for (final a in lead)
      if (a != SocialAct.no) a,
  ])) {
    i = 0;
  }
  if (!peelable(trail)) j = typed.length;
  final from = i;
  final saidNo = from > 0 && lead.contains(SocialAct.no);
  final opener = from > 0 ? lead.where(kOpeners.contains).firstOrNull : null;
  FollowUp withOpener(FollowUp f) => opener != null ? f._withOpener(opener) : f;

  // «ما فيه…؟», «ما عندك…؟» — a question about what there is: its «ما» says
  // nothing.
  final framed = all.sublist(i, j);
  final kept = [
    for (var k = 0; k < framed.length; k++)
      if (!(_canon(framed[k].w) == _ma &&
          k + 1 < framed.length &&
          w.thereIs.contains(_canon(framed[k + 1].w))))
        framed[k],
  ];
  // The question as typed, without the greeting: every typed unit with a word
  // left in it.
  String unitsOf(Set<int> kept) => [
    for (var u = 0; u < units.length; u++)
      if (kept.contains(u)) units[u],
  ].join(' ');
  final rest = i == 0 && j == typed.length && kept.length == all.length
      ? text
      : unitsOf({for (final x in kept) x.unit});
  final restWords = _positions([for (final x in kept) _canon(x.w)]);
  // A word read through its spelling (an alias, a clitic) is handed on as
  // the lists spell it.
  var respelt = false;
  for (var k = 0; k < restWords.length; k++) {
    if (restWords[k] != kept[k].w) respelt = true;
  }
  final core = [
    for (final x in restWords)
      if (!w.filler.contains(x)) x,
  ];
  final said = _line([for (final x in kept) x.w]);
  final asNew = withOpener(FollowUp._(FollowUpKind.newQuestion, query: rest));
  FollowUp newOne(String query) =>
      withOpener(FollowUp._(FollowUpKind.newQuestion, query: query));
  FollowUp refine(String query, String added, [String? area]) => withOpener(
    FollowUp._(FollowUpKind.refine, query: query, added: added, area: area),
  );
  FollowUp ask(AskWhat what) =>
      withOpener(FollowUp._(FollowUpKind.ask, what: what));
  FollowUp more() => withOpener(const FollowUp._(FollowUpKind.more));
  final pointed = active != null && shown.contains(active) ? active : null;

  // How many: «كم مكان فيه؟», «عددهم كم؟» — the last answer's, or the
  // catalogue's with nothing on screen; «عندكم» or «بالكل» asks about the
  // guide. «كم سعره؟» is not one.
  if (restWords.any(w.countAsk.contains) &&
      restWords.any(w.countNoun.contains) &&
      restWords.every(
        (x) =>
            w.countAsk.contains(x) ||
            w.countNoun.contains(x) ||
            w.countWords.contains(x) ||
            w.filler.contains(x),
      )) {
    final guide = restWords.any(w.guide.contains);
    return withOpener(FollowUp._(FollowUpKind.count, all: guide));
  }

  // Which place a reply is about: the one it numbers («ليش الثاني؟»), the one
  // it names, the one pointed at, or the first. A number with neither «ال» nor
  // «رقم» counts something: «فاتح ٢٤ ساعة؟».
  var nth = -1;
  for (var k = 0; k < restWords.length && nth < 0; k++) {
    if (w.ordinals.containsKey(restWords[k]) &&
        (restWords[k].startsWith('ال') ||
            (k > 0 && restWords[k - 1] == _raqm))) {
      nth = k;
    }
  }
  final number = nth < 0 ? -1 : w.ordinals[restWords[nth]]!;
  // A place named that is not on screen makes it a question of its own.
  final names = areas == null ? null : _names[areas];
  Iterable<String> unglued(String x) =>
      [x, x.replaceFirst(_particle, '')].map(_bareWord);
  final named = [
    if (names != null)
      for (final x in kept) ?unglued(x.w).where(names.contains).firstOrNull,
  ];
  final owner = named.isEmpty
      ? null
      : shown
            .where(
              (s) => named.every(screen?[s]?.name.contains ?? (_) => false),
            )
            .firstOrNull;
  final stranger = named.isNotEmpty && owner == null;
  FollowUp about(FollowUp Function(String slug) read) => withOpener(
    !onScreen
        ? const FollowUp._(FollowUpKind.ask, what: AskWhat.subject)
        : number >= shown.length
        ? FollowUp._(FollowUpKind.beyond, at: number + 1)
        : read(number >= 0 ? shown[number] : owner ?? pointed ?? shown.first),
  );
  FollowUp where(String slug) => FollowUp._(FollowUpKind.where, slug: slug);
  FollowUp pick(String slug) => FollowUp._(FollowUpKind.pick, slug: slug);
  FollowUp priceOf(String slug) =>
      FollowUp._(FollowUpKind.pick, slug: slug, price: true);

  final brief = restWords.length <= _short + 2;
  if (brief) {
    // «بس هذول؟»: the «بس» is a nod to the frame, and came off with it.
    if ((w.been.hasMatch(said) && w.beenVerb.hasMatch(said)) ||
        w.isThereMore.hasMatch(_line(typed))) {
      return onScreen ? more() : ask(AskWhat.subject);
    }
    if (onScreen && w.way.hasMatch(said)) return about(where);
    // «وإذا كنا عشرين؟»: how many are coming is asked of the place.
    final howMany =
        onScreen &&
        restWords.length > 1 &&
        restWords.any(w.group.hasMatch) &&
        restWords.every(
          (x) => w.group.hasMatch(x) || w.suppose.contains(x) || isCounted(x),
        );
    if (howMany || (!stranger && w.aboutIt.any((re) => re.hasMatch(said)))) {
      return about(pick);
    }
  }

  // «بعيد», «كم يبعد؟» — there is nothing on this screen to be far from; the
  // area is asked, as for «قريب مني».
  if (onScreen &&
      core.any(w.far.contains) &&
      core.every(
        (x) =>
            w.far.contains(x) ||
            w.negatorsChat.contains(x) ||
            w.price.contains(x) ||
            w.complaint.contains(x),
      )) {
    return ask(AskWhat.area);
  }
  // «كم يبعد عن السالمية؟»: the map says it.
  if (onScreen &&
      core.any(w.far.contains) &&
      _areaNamed([
            for (final x in core)
              if (!w.far.contains(x) && !w.price.contains(x)) x,
          ], areas) !=
          null) {
    return about(where);
  }

  // A complaint about the price — «غالي علي», «ما عندي فلوس» — is «أرخص»;
  // «هالمكان غالي؟» asks what it costs.
  final wish = restWords.any((x) => w.want.contains(x) && !w.going.contains(x));
  final dear =
      w.dearSaid.hasMatch(said) &&
      !wish &&
      !restWords.any(w.negatorsChat.contains);
  bool onlyDear() {
    for (var k = 0; k < kept.length; k++) {
      if (!w.dearSaid.hasMatch(' ${kept[k].w} ') &&
          !w.complaint.contains(restWords[k]) &&
          !_small(restWords[k])) {
        return false;
      }
    }
    return true;
  }

  if (ctx != null &&
      onScreen &&
      brief &&
      (w.broke.hasMatch(said) || (dear && onlyDear()))) {
    if (dear && asks && !restWords.any(w.complaint.contains)) {
      return about(priceOf);
    }
    const added = 'أرخص';
    return refine('${_replacingAsks(ctx.query, [_cheaper])} $added', added);
  }

  // «شيل السالمية»: the area comes off the question, and the rest is asked
  // again (the web's note).
  if (ctx != null &&
      onScreen &&
      restWords.length >= 2 &&
      w.unsay.contains(restWords.first)) {
    final named = _areaNamed([
      for (final x in restWords.skip(1))
        if (!w.filler.contains(x)) x,
    ], areas);
    final base = named == null
        ? ''
        : _withoutWords(ctx.query, (_) => false, areas).trim();
    if (named != null && base.isNotEmpty && base != ctx.query.trim()) {
      return newOne(base);
    }
  }

  // A constraint, not a «no» to the answer: «بدون شيشة», «مو بالسالمية»,
  // «غير المارينا». A «غير» before the topic itself is a «no».
  if (ctx != null && onScreen && brief) {
    final askedWords = _words(ctx.query).map(_bareWord).toSet();
    final at = restWords.indexWhere(
      (x) =>
          w.constrain.contains(x) ||
          x == _otherThan ||
          w.negatorsChat.contains(x),
    );
    final after = [
      if (at >= 0)
        for (final x in restWords.skip(at + 1))
          if (!w.filler.contains(x) && !w.want.contains(x)) x,
    ];
    bool thing(String x) => !_known(x) || w.refiners.contains(x);
    if (after.isNotEmpty) {
      final head = restWords[at];
      // «طيب غير الأول؟».
      if (head == _otherThan &&
          after.every(
            (x) =>
                w.ordinals.containsKey(x) ||
                w.last.contains(x) ||
                w.notThis.contains(x),
          )) {
        return more();
      }
      final aboutArea = _areaNamed(after, areas) != null;
      final onTopic = after
          .map(_bareWord)
          .any(
            (x) => askedWords.any(
              (a) =>
                  a.contains(x) || x.contains(a) || variantsOf(a).contains(x),
            ),
          );
      final constraint =
          (w.constrain.contains(head) &&
              !onTopic &&
              after.every(
                (x) =>
                    w.withoutThing.contains(x) ||
                    _areaNamed([x], areas) != null,
              )) ||
          ((w.negatorsChat.contains(head) || head == _otherThan) &&
              aboutArea) ||
          (head == _otherThan &&
              !onTopic &&
              after.every(thing) &&
              !after.every(w.more.contains));
      if (constraint) return refine('${ctx.query} $rest', rest);
      if (head == _otherThan && onTopic) {
        return withOpener(const FollowUp._(FollowUpKind.reject));
      }
    }
  }

  // A «no» to the answer: «مو هذي», «ما عجبني», «ما أبي بحر», «غلط». The
  // answer stays and he asks what instead; with nothing on screen, what about.
  final negation = brief
      ? _readNegation(restWords, {
          if (ctx != null) ..._words(ctx.query).map(_bareWord),
        })
      : (kind: 'none', words: const <String>[]);
  final wrong =
      (core.any(w.wrong.contains) &&
          core.every((x) => w.wrong.contains(x) || w.notThis.contains(x))) ||
      // «لا هذا ولا هذا».
      (saidNo &&
          restWords.contains('ولا') &&
          restWords.every((x) => w.notThis.contains(x) || x == 'ولا'));
  if (negation.kind == 'reject' || wrong) {
    return onScreen
        ? withOpener(const FollowUp._(FollowUpKind.reject))
        : ask(AskWhat.subject);
  }
  // «مو برا» is «داخلي», «ما أبي مكان زحمة» is «هادي» — the opposite, asked
  // for. Narrowed by the words themselves, «مو برا» went to the outdoors.
  if (negation.kind == 'swap') {
    final asked = [
      for (final x in negation.words)
        if (!w.filler.contains(x) && !w.more.contains(x)) x,
    ];
    final narrowing = asked.where((x) => !w.negatorsChat.contains(x));
    if (narrowing.isNotEmpty &&
        asked.length <= _short &&
        narrowing.every(w.refiners.contains)) {
      final added = asked.join(' ');
      return ctx != null && onScreen
          ? refine('${_replacingAsks(ctx.query, asked)} $added', added)
          : newOne(added);
    }
  }

  // «قريب منه», «مطعم قريب منه» — near the place pointed at: the rest of the
  // question, in that place's area. «منه» on its own is «than it»: «أرخص منه».
  if (onScreen &&
      screen != null &&
      brief &&
      core.any(
        (x) =>
            w.nearIt.contains(x) && (x.length > 4 || core.any(w.near.contains)),
      )) {
    final there = screen[pointed ?? shown.first]?.area;
    if (there != null) {
      bool isNear(String x) => w.near.contains(x) || w.nearIt.contains(x);
      final asked = {
        for (final x in kept)
          if (_canon(x.w) case final c
              when !isNear(c) && !w.filler.contains(c) && !w.where.contains(c))
            x.unit,
      };
      return newOne(
        asked.isEmpty
            ? there
            : '${asked.map((u) => units[u]).join(' ')} $there',
      );
    }
  }

  // «قريب مني» — there is nothing on this screen to be near to.
  if (core.any(w.near.contains) &&
      core.every(
        (x) =>
            w.near.contains(x) ||
            w.nearFiller.contains(x) ||
            w.where.contains(x) ||
            w.more.contains(x) ||
            w.ordinalFiller.contains(x),
      )) {
    return ask(AskWhat.area);
  }

  // A follow-up with nothing to follow: «غيره», «وين بالضبط؟», «الثاني» as the
  // first thing said, or after a question that found nothing. «وين» alone is
  // not one — «وين نروح» is the commonest question there is.
  bool followWord(String x) =>
      w.more.contains(x) ||
      x == _after ||
      (w.where.contains(x) && x != _whereAlone) ||
      w.ordinals.containsKey(x) ||
      w.last.contains(x) ||
      w.best.contains(x) ||
      w.price.contains(x) ||
      w.next.contains(x) ||
      w.prev.contains(x) ||
      asksFact(x);
  bool followOnly(String x) =>
      followWord(x) ||
      x == _whereAlone ||
      w.ordinalFiller.contains(x) ||
      w.factFiller.contains(x);
  if (ctx == null || !onScreen) {
    if (core.isNotEmpty && core.every(followOnly) && core.any(followWord)) {
      return ask(AskWhat.subject);
    }
    // «غيره أرخص» with nothing before it is «أرخص»: there is no «غيره» to give.
    if (core.any(w.more.contains) && !core.every(w.more.contains)) {
      return newOne(
        unitsOf({
          for (final x in kept)
            if (!w.more.contains(_canon(x.w))) x.unit,
        }),
      );
    }
    return asNew;
  }
  if (!brief) return asNew;
  // «لا أبي بحر» is another wish; «بس على البحر» narrows the one before.
  if (saidNo &&
      w.want.contains(restWords.first) &&
      core.length == 1 &&
      w.sea.contains(core.first)) {
    return asNew;
  }

  // «هذا», «ايه هذا» under an answer: a nod, never a search of the filler
  // word — but not «شنو هذا؟», «وريني», «أي شي».
  if (core.isEmpty &&
      restWords.any(w.notThis.contains) &&
      !restWords.any(w.asking.contains)) {
    return w.judged.contains(restWords.last) && asks
        ? about(pick)
        : withOpener(const FollowUp._(FollowUpKind.social, act: SocialAct.ok));
  }
  // «بعد؟», «عطني بعد» — «غيره».
  if (core.isNotEmpty && core.every((x) => x == _after)) return more();
  // «وبعدين؟», «وعقبها وين نروح؟» — the next stop: a new wish to go out.
  // «وبعدها وين نروح؟» is it too; «اللي بعدها» is the next card.
  bool nextStop(String x) =>
      w.then.contains(x) || (w.next.contains(x) && core.any(w.going.contains));
  if (core.any(nextStop) &&
      core.every(
        (x) =>
            nextStop(x) ||
            x == _whereAlone ||
            w.ordinalFiller.contains(x) ||
            w.want.contains(x),
      )) {
    return newOne(_goOut);
  }

  // A question about a fact the guide does not hold — «متى يفتح؟», «يبيله
  // حجز؟», «متى يفتح الثالث؟» — is about the place named, the one pointed at,
  // or the first. The list stays. «فاتح» and «مفتوح» are one only of what is on
  // screen: «مكان مفتوح» is open air.
  final fact = factAsked(rest);
  final its = owner == null ? const <String>[] : screen![owner]!.name;
  // What is asked of the one it numbers or names, without the number or the
  // name: with it there, «الثالث فيه شيشة؟» was not seen to ask, and «جرّب
  // ميس الغانم» sounded like a yes.
  bool itsName(String x) => unglued(x).any(its.contains);
  final bare = [
    for (var k = 0; k < kept.length; k++)
      if (!(number >= 0 && (k == nth || restWords[k] == _raqm)) &&
          !itsName(kept[k].w))
        kept[k],
  ];
  final asksOfIt = _line([for (final x in bare) x.w]);
  if (fact != null) {
    final open = fact.what == 'hours' && !wish && !restWords.contains(_place);
    if ((fact.sure || open) &&
        _words(fact.rest)
            .every((x) => _small(x) || its.contains(_bareWord(x)))) {
      return about(
        (slug) => FollowUp._(
          FollowUpKind.pick,
          slug: slug,
          price: fact.what == 'entry',
          facts: fact.what != 'entry',
          fact: fact.what,
        ),
      );
    }
  }

  // A position on screen: «الثاني», «رقم ٢», «الأخير», «أحسن واحد», «اللي
  // بعده» — and where it is, when that is what was asked: «وين الثاني؟». A
  // position past the end of what is on screen is [FollowUpKind.beyond].
  final price = core.any(w.price.contains);
  bool priceWord(String x) =>
      w.price.contains(x) || (price && w.how.contains(x));
  bool positional(String x) =>
      w.ordinals.containsKey(x) ||
      w.ordinalFiller.contains(x) ||
      w.last.contains(x) ||
      w.best.contains(x) ||
      w.where.contains(x) ||
      priceWord(x) ||
      w.next.contains(x) ||
      w.prev.contains(x);
  if (core.isNotEmpty && core.every(positional)) {
    // Two positions — «الأول ولا الثاني؟» — the earlier is the pick.
    final positions = core.map((x) => w.ordinals[x]).nonNulls;
    var at = positions.isEmpty
        ? null
        : positions.reduce((a, b) => a < b ? a : b);
    final fromAt = pointed != null ? shown.indexOf(pointed) : 0;
    if (at == null && core.any(w.next.contains)) at = fromAt + 1;
    if (at == null && core.any(w.prev.contains)) {
      at = fromAt < 1 ? 0 : fromAt - 1;
    }
    if (at != null && at >= shown.length) {
      return withOpener(FollowUp._(FollowUpKind.beyond, at: at + 1));
    }
    final slug = at != null
        ? shown[at]
        : core.any(w.last.contains)
        ? shown.last
        : core.any(w.best.contains)
        ? shown.first
        : null;
    if (slug != null) {
      return withOpener(
        core.any(w.where.contains)
            ? where(slug)
            : price
            ? priceOf(slug)
            : pick(slug),
      );
    }
  }

  // «كم سعره؟» — the place being pointed at, or the first.
  if (price &&
      core.every(
        (x) =>
            priceWord(x) ||
            w.where.contains(x) ||
            (core.length > 1 && _plate.hasMatch(x)),
      )) {
    return withOpener(priceOf(pointed ?? shown.first));
  }

  // Where — and only where: «وين بالضبط؟» is a follow-up, «وين أتعشى» is not.
  if (core.isNotEmpty && core.every(w.where.contains)) {
    return withOpener(where(pointed ?? shown.first));
  }

  // «غيره», «شي ثاني», «غير هذا» — and a bare «ثاني» is «another». «مطعم ثاني»
  // under restaurants is another of them.
  final asked = _words(ctx.query).expand(variantsOf).toSet();
  bool again(String x) =>
      w.countNoun.contains(x) || variantsOf(x).any(asked.contains);
  if (core.any(w.more.contains) &&
      core.every(
        (x) =>
            w.more.contains(x) ||
            w.notThis.contains(x) ||
            w.see.contains(x) ||
            again(x),
      )) {
    return more();
  }

  // A narrowing of the hour's picks asks the whole guide: the picks are eight
  // places, and narrowing inside them found a souq for children.
  final topicless =
      isTopicless(ctx.query) || isTopicless(_replacingAsks(ctx.query, core));

  // Narrowing: short, and every word one that narrows. A negator narrows
  // nothing by itself: it travels with the word it negates. «داخلي أحسن», «مثل
  // الأول بس هادي»: the rest of it narrows.
  final like = _likeIt.hasMatch(said);
  bool beside(String x) =>
      core.length > 1 &&
      (w.fit.contains(x) ||
          w.see.contains(x) ||
          w.near.contains(x) ||
          w.has.contains(x) ||
          w.best.contains(x) ||
          w.nearIt.contains(x) ||
          (like && w.ordinals.containsKey(x)));
  final refining = [
    for (final x in core)
      if (!w.more.contains(x) && !beside(x))
        w.outsideBad.contains(x) ? _inside : x,
  ];
  final narrowing = refining.where(
    (x) => !w.negatorsChat.contains(x) && x != _after,
  );
  // «فيه شيشة؟», «عندهم برجر؟»: which of these has it — when one is said to.
  // Of the place being pointed at, it is a question about that place.
  final has = w.hasIt.hasMatch(asksOfIt);
  bool holds(String slug, String x) =>
      variantsOf(x)
          .any((v) => screen?[slug]?.says.contains(_bareWord(v)) ?? false);
  bool says(String x) => ctx.ranked.any((s) => holds(s, x));
  // «الجلسة برا ولا داخل؟»: which it is, not two asks.
  final or = restWords.indexWhere(_orWord.hasMatch, 1);
  final either =
      or > 0 &&
      !wish &&
      [
        restWords.sublist(0, or),
        restWords.sublist(or + 1),
      ].every((side) => side.any(w.refiners.contains));
  // A dinner asked for after a coffee is another stop, not a kind of coffee.
  if (refining.isNotEmpty &&
      refining.every(w.dinner.contains) &&
      _words(ctx.query).any(w.cafe.contains)) {
    return asNew;
  }
  if (narrowing.isNotEmpty &&
      refining.length <= _short &&
      !(has && (pointed != null || owner != null || number >= 0)) &&
      narrowing.every((x) => w.refiners.contains(x) || (has && says(x)))) {
    // The soft words — «شوي», «مع» — are left out of what is added.
    final asTyped =
        core.length == refining.length &&
        !respelt &&
        !restWords.any((x) => w.soft.contains(x) || w.outsideBad.contains(x));
    final added = asTyped ? rest : refining.join(' ');
    final query = '${_replacingAsks(ctx.query, refining)} $added';
    return topicless ? newOne(query) : refine(query, added);
  }

  // A place on screen named by a word of its name — «شرق» under souqs — is
  // that place. A kind of place is not a name.
  if (screen != null) {
    final words = [
      for (final x in core)
        if (!w.where.contains(x) && !w.price.contains(x)) _bareWord(x),
    ];
    final hits = words.isEmpty || words.any(w.kinds.contains)
        ? const <String>[]
        : [
            for (final s in shown)
              if (screen[s] case final row? when words.every(row.name.contains))
                s,
          ];
    if (hits.length == 1) {
      return withOpener(
        core.any(w.where.contains)
            ? where(hits.first)
            : price
            ? priceOf(hits.first)
            : pick(hits.first),
      );
    }
  }

  // An area: the last answer, there. An area replaces one said before, and
  // «بنفس المنطقة» is where the place pointed at is.
  String? here() => screen?[pointed ?? shown.first]?.area;
  final area =
      _areaNamed(core, areas) ?? (_sameArea.hasMatch(said) ? here() : null);
  if (area != null) {
    final base = _withoutWords(ctx.query, (_) => false, areas);
    final query = '$base $area'.trim();
    return topicless ? newOne(query) : refine(query, rest, area);
  }

  // What asks for nothing new and points at the place is about it. «مكان فيه
  // نت», «مطعم فيه شيشة» ask for a place that has it, «فيه سينما بالأفنيوز؟»
  // about another one.
  bool kind(String x) => w.kinds.contains(x) && !again(x);
  bool wantsOneWith() {
    for (var k = 0; k + 1 < restWords.length; k++) {
      final x = restWords[k];
      if (w.has.contains(restWords[k + 1]) &&
          (w.kinds.contains(x) ||
              (_somewhere.hasMatch(x) &&
                  !(k > 0 && _anyOf.hasMatch(restWords[k - 1]))))) {
        return true;
      }
    }
    return false;
  }

  final asksNew =
      wish ||
      stranger ||
      core.any(kind) ||
      restWords.contains(_whereAlone) ||
      wantsOneWith() ||
      (has &&
          !_theirs.hasMatch(said) &&
          (_inThere.hasMatch(asksOfIt) ||
              bare.any((x) => x.w.startsWith('بال') && !_known(_canon(x.w)))));
  if (!asksNew || (number >= 0 && !stranger && !core.any(kind))) {
    final things = [
      for (final x in core)
        if (!_small(x) &&
            !w.has.contains(x) &&
            !w.judged.contains(x) &&
            !w.refiners.contains(x) &&
            !w.best.contains(x) &&
            !again(x) &&
            !itsName(x))
          x,
    ];
    // «يبيعون ذهب؟» is about the gold; «يوصلون؟» about nothing else.
    final claims = things.where(
      (x) => things.length < 2 || !w.doThey.hasMatch(_line([x])),
    );
    final whether =
        has || w.can.hasMatch(asksOfIt) || w.doThey.hasMatch(asksOfIt);
    final pointsAtIt =
        number >= 0 ||
        owner != null ||
        dear ||
        has ||
        either ||
        [w.it, w.its, w.they, w.can, w.choice].any((re) => re.hasMatch(said)) ||
        (core.any(w.judged.contains) && things.length < 2);
    if (pointsAtIt) {
      return about((slug) {
        if (core.any((x) => w.where.contains(x) && !_pronoun.hasMatch(x))) {
          return where(slug);
        }
        if (dear) return priceOf(slug);
        // A thing the guide does not say of it is one it does not hold.
        final wanted = [if (whether) ...claims, ...core.where(w.seen.contains)];
        if (wanted.every((x) => holds(slug, x))) return pick(slug);
        // Not in his own mouth: «ما أدري إذا أقدر أسبح فيه». Nor with the «و»
        // it was joined on with.
        final front = bare.firstOrNull?.w ?? '';
        final and =
            front.startsWith('و') &&
            (_canon(front) == front.substring(1) ||
                w.doThey.hasMatch(asksOfIt));
        final asked = unitsOf({for (final x in bare) x.unit})
            .substring(and ? 1 : 0)
            .replaceFirst(_whether, '')
            .replaceFirst(_marksAtEnd, '');
        return FollowUp._(
          FollowUpKind.pick,
          slug: slug,
          facts: true,
          asked: _notHis.hasMatch(asked) ? '' : asked,
        );
      });
    }
  }

  // An area said first is kept for the topic that follows: «السالمية» then
  // «قهوة» is coffee there.
  final first = _areaNamed([
    for (final x in _words(ctx.query))
      if (!w.filler.contains(x) && !w.want.contains(x) && x != _whereAlone) x,
  ], areas);
  if (first != null && !core.any((x) => _areaNamed([x], areas) != null)) {
    return newOne('$rest $first');
  }

  return asNew;
}

/// What fits a narrowing, first (`fitFirst` on the web): the cheapest band
/// for a cheap ask, an indoor place for an inside one, a place whose own
/// match holds every other word. [fits] says whether the first one does.
({List<String> slugs, bool fits}) fitFirst(
  List<String> slugs,
  String added,
  ({int priceLevel, String setting, List<String> tokens}) Function(String)
  info, [
  String? query,
]) {
  final asks = readAsks(added);
  final held = readAsks(query ?? added);
  final rows = [for (final s in slugs) (s: s, p: info(s))];
  final things = _words(added)
      .where(
        (x) =>
            !w.filler.contains(x) &&
            !w.negatorsChat.contains(x) &&
            !_company.contains(x) &&
            !w.more.contains(x) &&
            x != _after &&
            !w.mood.contains(x),
      )
      .toList();
  bool holds(List<String> tokens, String t) => tokens.any(
    (k) => k == t || _bareWord(k) == _bareWord(t) || _canon(k) == t,
  );
  // «أرخص» moves the cheapest of what the answer was about (the web's note):
  // the topic is the question's words the first place answers.
  final topic = _words(query ?? added)
      .where(
        (x) =>
            !w.filler.contains(x) &&
            !w.negatorsChat.contains(x) &&
            rows.isNotEmpty &&
            holds(rows.first.p.tokens, x),
      )
      .toList();
  bool onTopic(List<String> tokens) => topic.every((t) => holds(tokens, t));
  final topical = rows.where((r) => onTopic(r.p.tokens)).toList();
  final pool = topical.isNotEmpty ? topical : rows;
  final cheapest = pool.isEmpty
      ? 0
      : pool.map((r) => r.p.priceLevel).reduce((a, b) => a < b ? a : b);
  bool? fit(({int priceLevel, String setting, List<String> tokens}) p) =>
      held.inside && !asks.inside && p.setting == 'outdoor'
      ? false
      : asks.cheap
      ? onTopic(p.tokens) && p.priceLevel == cheapest
      : asks.inside
      ? p.setting == 'indoor'
      : asks.outside
      ? p.setting != 'indoor'
      : asks.part != null || things.isEmpty
      ? null
      : things.every((t) => holds(p.tokens, t));
  // «أغلى», «فخم»: the lead only when the first is in the dearest band, and
  // nothing is moved.
  if (!asks.cheap && _words(added).any(w.dearAsk.contains)) {
    final dearest = rows.isEmpty
        ? 0
        : rows.map((r) => r.p.priceLevel).reduce((a, b) => a > b ? a : b);
    return (
      slugs: slugs,
      fits: rows.isNotEmpty && rows.first.p.priceLevel == dearest,
    );
  }
  final marks = [for (final r in rows) fit(r.p)];
  if (marks.every((m) => m == null)) return (slugs: slugs, fits: true);
  final yes = [
    for (var k = 0; k < rows.length; k++)
      if (marks[k] == true) rows[k].s,
  ];
  if (yes.isEmpty) return (slugs: slugs, fits: false);
  return (
    slugs: [
      ...yes,
      for (var k = 0; k < rows.length; k++)
        if (marks[k] != true) rows[k].s,
    ],
    fits: true,
  );
}

/// Where a place is, as he says it: its name and its area — once. «شاطئ الشعب
/// — الشعب.» said the area twice (14 October). Matched as whole words, folded.
String whereLine(Place p) =>
    _line(splitWords(normalise(p.nameAr)))
        .contains(_line(splitWords(normalise(p.areaAr))))
    ? '${p.nameAr}.'
    : '${p.nameAr} — ${p.areaAr}.';

/// A narrowed question's places, kept to the ones the answer it narrows had
/// found, in the narrowed order: «قهوة» then «أرخص» is cheaper coffee, not
/// everything cheap with the zoo in it.
List<String> withinAnswer(List<String> ranked, ChatContext ctx) {
  final had = ctx.ranked.toSet();
  return ranked.where(had.contains).toList();
}

/// The next places of the same answer, for «غيره». Empty when it has none.
List<String> nextPlaces(ChatContext ctx, [int count = 8]) {
  final seen = ctx.seen.toSet();
  return ctx.ranked.where((s) => !seen.contains(s)).take(count).toList();
}

/// The replies offered under an answer — only the ones that would change it,
/// at most four, so the row stays one row on a phone.
List<String> followUpChips(
  ChatContext ctx,
  List<Place> shown, {
  required int month,
  required int hour,
}) {
  final asked = _words(ctx.query).toSet();
  bool has(List<String> words) =>
      words.any((x) => asked.contains(normalise(x)));
  final chips = <String>[];
  if (!has(const ['رخيص', 'رخيصه', 'ارخص', 'اقتصادي', 'ميزانيه']) &&
      shown.any((p) => p.priceLevel > 1)) {
    chips.add('أرخص');
  }
  if (isSummerMonth(month) &&
      !isKuwaitNight(hour) &&
      !has(const ['داخلي', 'مكيف', 'برا', 'بحر']) &&
      shown.any((p) => p.setting != 'indoor' && p.summerOk != true)) {
    chips.add('داخلي');
  }
  if (!has(const ['عيال', 'للعيال', 'اطفال', 'عائلي']) && chips.length < 2) {
    chips.add('للعيال');
  }
  if (nextPlaces(ctx).isNotEmpty) chips.add('غيره');
  chips.add('وين بالضبط؟');
  return chips.take(4).toList();
}
