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
/// folds them. Replayed against the web's own readings in
/// `test/salem_followup_test.dart` (the `followups` block of
/// `search_parity.json`).
library;

import 'answer_order.dart' show readAsks;
import 'models.dart';
import 'search.dart' show isTopicless, normalise;
import 'search_data.g.dart' show kCompanyWords;
import 'social_act.dart';

export 'social_act.dart' show SocialAct;
import 'voice_lines.dart' show isKuwaitNight, isSummerMonth;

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

/// A message that is not about places. The first four are also the greetings
/// said in front of a question ([FollowUp.opener]). Named as the web names
/// them, so `name` is the wire value.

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

  /// A [FollowUpKind.count] of the whole guide («كم مكان عندكم بالكل؟»).
  final bool all;

  /// The position asked for, counted from one, for [FollowUpKind.beyond].
  final int? at;

  /// What was said, for [FollowUpKind.social].
  final SocialAct? act;

  /// What is asked back, for [FollowUpKind.ask].
  final AskWhat? what;

  /// A greeting said in front of the message — one of the first four
  /// [SocialAct]s — answered before the answer.
  final SocialAct? opener;

  const FollowUp._(
    this.kind, {
    this.query,
    this.added,
    this.area,
    this.slug,
    this.price = false,
    this.facts = false,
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
    all: all,
    at: at,
    act: act,
    what: what,
    opener: o,
  );

  /// The web's `kind` string, for the parity fixtures.
  String get wire => switch (kind) {
    FollowUpKind.newQuestion => 'new',
    FollowUpKind.refine => 'refine',
    FollowUpKind.more => 'more',
    FollowUpKind.pick => 'pick',
    FollowUpKind.where => 'where',
    FollowUpKind.count => 'count',
    FollowUpKind.beyond => 'beyond',
    FollowUpKind.reject => 'reject',
    FollowUpKind.social => 'social',
    FollowUpKind.ask => 'ask',
  };
}

Set<String> _fold(List<String> words) => {for (final w in words) normalise(w)};

/// Words that carry nothing: «أبي واحد يكون…», «طيب», «لو سمحت».
final Set<String> _filler = _fold(const [
  'ابي',
  'ابيه',
  'ابيها',
  'ابيهم',
  'ابغى',
  'ابا',
  'بغيت',
  'نبي',
  'عطني',
  'عطيني',
  'وريني',
  'شي', //
  'شيء', 'مكان', 'واحد', 'وحده', 'يكون', 'تكون', 'فيه', 'في', 'هذا', //
  'هذي', 'هذاك', 'طيب', 'اوكي', 'اوك', 'ok', 'يعني', 'و', 'بس', 'حلو', //
  'زين', 'عن', 'على', 'ع', 'ال', 'انا', 'احنا', 'لو', 'سمحت', 'تكفى', //
  'ممكن', 'شنو', 'شو', 'ايش', 'عاد', 'هم', 'كذا', 'اذا', 'يا', //
  'سالم', 'الله', 'يخليك', 'لي', 'لنا', 'حق', 'مال', 'عندك', 'عندكم', //
  'يوجد', 'موجود', 'موجوده',
  // «مافيه…؟» typed as one word: the question about what there is.
  'مافيه', 'مافي', 'ماعندك', 'ماعندكم',
  // Small words beside a follow-up (December): each made «مع العيال», «أرخص
  // شوي» a new search of the word left over.
  'مع', 'شوي', 'شويه', 'من', 'منهم', 'منها', 'نفس', 'الشي', 'يم', 'عند', //
  'وش', 'انت', 'is', 'it', 'the', 'a', 'please', 'one',
]);

/// «غيره» — the next places of the same answer.
final Set<String> _more = _fold(const [
  'غيره', 'غيرها', 'غيرهم', 'غير', 'ثاني', 'ثانيه', 'ثانين', 'زود', //
  'اكثر', 'باقي', 'كمان', 'المزيد', 'مزيد', 'خيارات', 'اقتراحات', //
  'بدايل', 'بديل',
]);

/// «وين بالضبط؟» — where, for the place being pointed at.
final Set<String> _where = _fold(const [
  'وين', 'وينه', 'وينها', 'وينهم', 'موقع', 'الموقع', 'موقعه', 'موقعها', //
  'لوكيشن', 'اللوكيشن', 'طريق', 'الطريق', 'بالضبط', 'مكانه', 'مكانها', //
  'خريطه', 'الخريطه', 'العنوان', 'عنوانه', 'هو', 'هي',
]);

/// «الثاني», «رقم ٣» — one of the places on screen, by its position. To the
/// tenth by name and to forty by number, so a position past the end of what is
/// on screen is read as one ([FollowUpKind.beyond]) rather than searched.
final Map<String, int> _ordinals = {
  for (final w in const ['الاول', 'اول', 'اولها', 'الاولى']) normalise(w): 0,
  for (final w in const ['الثاني', 'الثانيه', 'ثانيها']) normalise(w): 1,
  for (final w in const ['الثالث', 'الثالثه', 'ثالث', 'ثالثها'])
    normalise(w): 2,
  for (final w in const ['الرابع', 'الرابعه', 'رابع']) normalise(w): 3,
  for (final w in const ['الخامس', 'الخامسه', 'خامس']) normalise(w): 4,
  for (final w in const ['السادس', 'السادسه', 'سادس']) normalise(w): 5,
  for (final w in const ['السابع', 'السابعه', 'سابع']) normalise(w): 6,
  for (final w in const ['الثامن', 'الثامنه', 'ثامن']) normalise(w): 7,
  for (final w in const ['التاسع', 'التاسعه', 'تاسع']) normalise(w): 8,
  for (final w in const ['العاشر', 'العاشره', 'عاشر']) normalise(w): 9,
  for (var d = 1; d <= 40; d++) '$d': d - 1,
};
// «ولا/او» join two positions, «الأول ولا الثاني؟»: the earlier is the pick.
final Set<String> _ordinalFiller = _fold(const [
  'رقم', 'المكان', 'اللي', 'الي', 'خلنا', 'ناخذ', 'نروح', 'ابي', 'ودي', //
  'هذا', 'واحد', 'اخترت', 'باخذ', 'قصدي', 'اقصد', 'غلطت', 'خلاص', 'ولا', 'او',
]);

/// «اللي بعده», «اللي قبله» — the next or the previous card from the one
/// pointed at.
final Set<String> _next = _fold(const [
  'بعده',
  'بعدها',
  'التالي',
  'الجاي',
  'next',
]);
final Set<String> _prev = _fold(const ['قبله', 'قبلها', 'السابق', 'previous']);

/// «رقم اثنين» — a number said in words, read only after «رقم».
final Map<String, String> _cardinal = {
  normalise('واحد'): '1',
  for (final w in const ['اثنين', 'ثنين', 'ثنتين']) normalise(w): '2',
  for (final w in const ['ثلاثه', 'ثلاث']) normalise(w): '3',
  for (final w in const ['اربعه', 'اربع']) normalise(w): '4',
  for (final w in const ['خمسه', 'خمس']) normalise(w): '5',
};
final String _raqm = normalise('رقم');

/// «وين» on its own — see [readFollowUp].
final String _whereAlone = normalise('وين');
final Set<String> _last = _fold(const ['الاخير', 'الاخيره', 'اخر', 'اخرها']);

/// «أحسن واحد» is the first place: the answer's order IS its best guess.
final Set<String> _best = _fold(const [
  'احسن', 'الاحسن', 'افضل', 'الافضل', 'احلى', 'الاحلى', //
  // «اختار لي», «وش رايك؟» ask him to choose (December).
  'اختار', 'اختر', 'اختارلي', 'تنصح', 'تنصحني', 'نصيحتك', 'رايك', 'احسنهم', //
  'افضلهم', 'اشهر',
]);

/// «كم سعر الأول؟» is the first place, and its card says the price band.
final Set<String> _price = _fold(const [
  'كم', 'بكم', 'سعر', 'سعره', 'سعرها', 'اسعار', 'الاسعار', 'اسعاره', //
  'اسعارها', 'السعر',
]);

/// «قريب مني», «وين أقرب واحد» — the screen does not know where anyone is.
final Set<String> _near = _fold(const [
  'قريب', 'قريبه', 'اقرب', 'الاقرب', 'جنبي', 'حذالي', 'near', 'nearby', //
  'closest', 'nearest',
]);
final Set<String> _nearFiller = _fold(const [
  'مني', 'منا', 'عندي', 'عندنا', 'me', 'us', //
]);

/// Words that narrow an answer. «مو غالي» is two of them. «قريب» is not one:
/// the order cannot know what is near (see [_near]). The negators are here so
/// «وما»/«ومو» lose their «و»; a negator on its own narrows nothing.
final Set<String> _refiners = _fold(const [
  // the price
  'رخيص', 'رخيصه', 'ارخص', 'اقتصادي', 'ميزانيه', 'بلاش', 'غالي', 'مو', //
  'ما', 'مب',
  // inside or out
  'داخلي', 'داخل', 'مكيف', 'مكيفه', 'مسكر', 'برا', 'بره', 'خارجي', 'مكشوف',
  // who with
  'عيال', 'للعيال', 'لعيال', 'اطفال', 'للاطفال', 'صغار', 'عائلي', 'عائليه', //
  'عايلي', 'عائله', 'عايله', 'شباب', 'للشباب', 'بنات', 'ربع', 'الربع', //
  'للربع', 'شخصين', 'زوجتي', 'رومانسي',
  // the kind of outing
  'هادي', 'هادئ', 'هاديه', 'زحمه', 'رايق', 'فخم', 'بحر', 'البحر', 'عالبحر', //
  'بالبحر', 'شاطئ', 'منظر',
  // the hour
  'ليل', 'بالليل', 'الليله', 'سهره', 'عشا', 'غدا', 'فطور', 'ريوق', 'الصبح', //
  'العصر', 'الحين', 'باجر', 'الويكند',
  'كويتي', 'كويتيه', 'المغرب', 'مغرب', 'الغروب', 'بدري', 'الظهر',
  // Who is coming: the search drops these, so «مطعم» → «مع زوجتي» narrows.
  ...kCompanyWords,
]);

/// Spellings of a word the lists know (`ALIAS` on the web): canonical →
/// variants.
final Map<String, String> _alias = {
  for (final e in const {
    'غالي': 'اغلى',
    'هادي': 'اهدى هدوء quiet',
    'فخم': 'افخم',
    'بالضبط': 'بالظبط بالزبط exactly',
    'بكم': 'بجم بتشم',
    'سعر': 'سعرهم اسعارهم price',
    'باجر': 'باتشر',
    'بلاش': 'مجاني مجانا مجانيه free',
    'ثاني': 'تاني',
    'غيره': 'غيرو more another else other others',
    'وين': 'فين',
    'وينه': 'where',
    'الموقع': 'location map address',
    'ارخص': 'cheaper cheapest',
    'رخيص': 'cheap',
    'داخلي': 'indoor indoors inside',
    'برا': 'outdoor outdoors outside',
    'للعيال': 'kids children',
    'عائلي': 'family',
    'الاول': 'first',
    'الثاني': 'second التاني',
    'الثالث': 'third',
    'الرابع': 'fourth',
    'الخامس': 'fifth',
    'الاخير': 'last',
    'احسن': 'best',
  }.entries)
    for (final w in e.value.split(' ')) normalise(w): normalise(e.key),
};

/// A particle glued to a word, peeled only when what is left is known; «و»
/// first, so «والثاني» is «الثاني» and not «ثاني».
const List<String> _clitics = [
  'و',
  'بال',
  'وال',
  'لل',
  'عال',
  'ال',
  'ب',
  'ل',
  'ع',
];

/// «كم مكان فيه؟», «عددهم كم؟» — a count. It needs a word for what is
/// counted: «كم» alone, and «كم سعره؟», stay price questions.
final Set<String> _countAsk = _fold(const [
  'كم',
  'عدد',
  'العدد',
  'عددهم',
  'عددها',
]);
final Set<String> _countNoun = _fold(const [
  'مكان', 'اماكن', 'الاماكن', 'واحد', 'عدد', 'العدد', 'عددهم', 'عددها', //
  'خيار', 'خيارات', 'نتيجه', 'نتايج', 'نتائج', 'محل', 'محلات',
]);
final Set<String> _countWords = _fold(const [
  'لقيت', 'طلع', 'طلعت', 'كلها', 'كلهم', 'بالكل', 'تقريبا', //
]);

/// A «no» to the answer, and the words it is said with — see [_readNegation].
/// «ولا» is not one: it is «or», and is never peeled to «لا».
final Set<String> _negators = _fold(const [
  'مو', 'ما', 'مب', 'مش', 'موب', 'مهوب', 'لا', //
]);

/// Skipped between a negator and what it negates: «ما أبي أروح البحر».
final Set<String> _want = _fold(const [
  'ابي', 'ابغى', 'ابا', 'نبي', 'نبغى', 'ودي', 'بغيت', 'اروح', 'نروح', //
  'اطلع', 'نطلع',
]);

/// What a «no» says after its negator, and needs nothing after it.
final Set<String> _notThis = _fold(const [
  'هذا', 'هذي', 'هذاك', 'هذيك', 'هذول', 'هذولا', 'هاذي', 'هاذا', 'ذا', 'ذي', //
  'اللي', 'الي', 'كذا', 'عجبني', 'هذيل', 'هذيلا', 'يعجبني', 'عاجبني', //
  'عجبتني', 'تعجبني', //
  'عاجبتني', 'حبيته', 'حبيتها', 'احبه', 'احبها', 'ابيه', 'ابيها', 'ابيهم', //
  'ابغاه', 'ابغاها', 'حلو', 'حلوه', 'زين', 'زينه', 'صح', 'مناسب', 'مناسبه', //
  'يصلح', 'ينفع',
]);

/// «غلط», «خايس» — a «no» with no negator.
final Set<String> _wrong = _fold(const [
  'غلط',
  'خطا',
  'سيء',
  'سيئ',
  'سيئه',
  'خايس',
  'خايسه',
  'زفت',
  'بايخ',
  'بايخه', //
]);

/// «مو غالي» — the one pair `answerOrder` reads.
final Set<String> _dear = _fold(const ['غالي', 'غاليه', 'مكلف']);

/// A word that a negator turns into another narrowing: «مو برا» is «داخلي».
final Map<String, String> _opposite = {
  for (final w in const ['برا', 'بره', 'خارجي', 'مكشوف']) normalise(w): 'داخلي',
  for (final w in const ['داخلي', 'داخل', 'مكيف', 'مكيفه', 'مسكر'])
    normalise(w): 'برا',
  normalise('زحمه'): 'هادي',
  // «مو حر» was a «no» to the answer.
  for (final w in const ['حر', 'حار', 'شمس']) normalise(w): 'داخلي',
};

/// «ما فيه…؟», «ما عندك…؟» — a question about what there is: its «ما» says
/// nothing and is dropped before anything reads it.
final Set<String> _thereIs = _fold(const [
  'فيه', 'في', 'عندك', 'عندكم', 'يوجد', 'موجود', //
]);
final String _ma = normalise('ما');

/// What the negators in a short reply do (`readNegation` on the web): none,
/// kept (`مو غالي`), a «no» to the answer, or the opposite narrowing asked
/// for, as [words].
({String kind, List<String> words}) _readNegation(List<String> words) {
  const none = (kind: 'none', words: <String>[]);
  if (!words.any(_negators.contains)) return none;
  bool says(String w) =>
      !_filler.contains(w) && !_want.contains(w) && !_negators.contains(w);
  final out = <String>[];
  var swapped = false;
  for (var k = 0; k < words.length; k++) {
    final w = words[k];
    if (!_negators.contains(w)) {
      out.add(w);
      continue;
    }
    var n = k + 1;
    while (n < words.length &&
        !_notThis.contains(words[n]) &&
        !says(words[n])) {
      n++;
    }
    final next = n < words.length ? words[n] : null;
    if (next != null && _dear.contains(next)) {
      out.add(w);
      continue;
    }
    final opposite = next == null ? null : _opposite[next];
    if (opposite != null) {
      out.add(opposite);
      swapped = true;
      k = n;
      continue;
    }
    // A «no»: only when nothing after it asks for something else.
    final after = words
        .sublist(n + 1 > words.length ? words.length : n + 1)
        .where((x) => says(x) && !_notThis.contains(x));
    return after.isEmpty ? (kind: 'reject', words: <String>[]) : none;
  }
  return swapped
      ? (kind: 'swap', words: out)
      : (kind: 'keep', words: <String>[]);
}

/// The things people say to a person and not to a search box, matched as
/// whole words: «السلام» opens «السلام عليكم» and is never looked for inside
/// «قصر السلام». The web's `SOCIAL`, in the same order.
const List<(SocialAct, List<String>)> _social = [
  (
    SocialAct.salam,
    [
      'السلام عليكم',
      'سلام عليكم',
      'سلامو عليكم',
      'السلام عليكم ورحمه الله',
      'السلام عليكم ورحمه الله وبركاته',
      'السلام',
      'سلام',
    ],
  ),
  (
    SocialAct.greet,
    [
      'هلا',
      'هلا وغلا',
      'هلا فيك',
      'هلا بك',
      'اهلا',
      'اهلين',
      'اهلا وسهلا',
      'مرحبا',
      'مرحبتين',
      'هاي',
      'هااي',
      'هلو',
      'hi',
      'hello',
      'hey',
      'hala',
      'salam',
      'حياك',
      'الله يحييك',
      'سلامات',
      'الو',
      'alo',
      'تسمعني',
      'انت موجود',
      'انت موجوده',
      'عيدك مبارك',
      'عيد مبارك',
      'كل عام وانت بخير',
      'كل عام وانتم بخير',
      'عساكم من عواده',
    ],
  ),
  (
    SocialAct.morning,
    ['صباح الخير', 'صباح النور', 'صباح الورد', 'صباحو', 'good morning'],
  ),
  (
    SocialAct.evening,
    ['مساء الخير', 'مساء النور', 'مساء الورد', 'مسا الخير', 'good evening'],
  ),
  (
    SocialAct.how,
    [
      'شلونك',
      'اشلونك',
      'شلونك اليوم',
      'شلون حالك',
      'شخبارك',
      'شخبارك اليوم',
      'شلون الحال',
      'كيفك',
      'كيف حالك',
      'عساك بخير',
      'عساك طيب',
      'how are you',
      'shlonik',
    ],
  ),
  (
    SocialAct.thanks,
    [
      'شكرا',
      'شكرن',
      'شكرا لك',
      'شكرا جزيلا',
      'مشكور',
      'مشكوره',
      'تسلم',
      'تسلم يدك',
      'تسلم ايدك',
      'ما قصرت',
      'كفو',
      'مرسي',
      'ميرسي',
      'ثانكس',
      'ثانكيو',
      'جزاك الله خير',
      'يزاك الله خير',
      'الله يجزاك خير',
      'thanks',
      'thanks a lot',
      'thank you',
      'thank you so much',
      'thank you very much',
      'thankyou',
      'thx',
      'tnx',
      'ty',
      'shukran',
      'mashkoor',
      'مشكورين',
      'تسلمون',
      'تسلمين',
      'يسلمو',
      'يسلموا',
      'يسلمو ايدك',
      'ما تقصر',
      'ما تقصرون',
      'ما قصرتوا',
      'كفيت ووفيت',
      'الله يحفظك',
      'الله يسعدك',
      'الله يوفقك',
      'الله يخليك',
      'ربي يحفظك',
      'ربي يسعدك',
      'عساك على القوه',
      'عساك عالقوه',
      'ممنون',
      'ممنونك',
      'ممنونين',
      'تشكر',
      'thank u',
    ],
  ),
  (
    SocialAct.afia,
    ['يعطيك العافيه', 'عطاك الله العافيه', 'يعطيك الف عافيه', 'يعطيك الصحه'],
  ),
  (
    SocialAct.who,
    [
      'مين انت',
      'منو انت',
      'من انت',
      'انت مين',
      'انت منو',
      'شنو اسمك',
      'وش اسمك',
      'شسمك',
      'شو اسمك',
      'اسمك',
      'شنو انت',
      'انت شنو',
      'انت بوت',
      'انت روبوت',
      'انت انسان',
      'انت روبوت ولا انسان',
      'انت انسان ولا روبوت',
      'انت حقيقي',
      'انت ذكاء اصطناعي',
      'منو معاي',
      'اكلم منو',
      'انت سالم',
      'وين سالم',
      'ابي سالم',
      'ابي اكلم سالم',
      'who are you',
      'what is your name',
      'whats your name',
    ],
  ),
  (
    SocialAct.notShouq,
    [
      'انت شوق',
      'هذي شوق',
      'انت شوق ولا سالم',
      'وين شوق',
      'ابي شوق',
      'ابي اكلم شوق',
      'شلون اكلم شوق',
    ],
  ),
  (
    SocialAct.help,
    [
      'شنو تقدر تسوي',
      'شنو تسوي',
      'شنو تسوي بالضبط',
      'وش تقدر تسوي',
      'وش تسوي',
      'شتسوي',
      'شنو عندك',
      'وش عندك',
      'شعندك',
      'ساعدني',
      'ممكن تساعدني',
      'كيف استخدمك',
      'شلون استخدمك',
      'شلون استخدمه',
      'شلون تشتغل',
      'شلون تشتغلين',
      'شلون يشتغل',
      'help',
      'what can you do',
      'ما فهمت',
      'ما فهمتك',
      'مو فاهم',
      'ما ادري',
      'مادري',
      'ما اعرف',
      'محتار',
    ],
  ),
  (
    SocialAct.bye,
    [
      'مع السلامه',
      'باي',
      'يلا سلام',
      'فمان الله',
      'في امان الله',
      'تصبح علي خير',
      'تصبحون علي خير',
      'الله وياك',
      'bye',
      'goodbye',
    ],
  ),
  (
    SocialAct.ok,
    [
      'اوكي',
      'اوك',
      'اوكيه',
      'ok',
      'okay',
      'تمام',
      'طيب',
      'زين',
      'ماشي',
      'حلو',
      'ايه',
      'اي',
      'ايه هذا',
      'اي هذا',
      'اكيد',
      'نعم',
      'يب',
      'يس',
      'yes',
      'هه',
      'ه',
      'هاها',
      'lol',
      'ابشر',
      'ابشري',
      'ابشروا',
      'خلاص',
      'تم',
      'بس',
      'عدل',
      'يلا',
      'يالله',
      'انزين',
      'ما شاء الله',
      'ماشاء الله',
      'ماشالله',
      'تبارك الله',
      'حلوه',
      'روعه',
      'رهيب',
      'واو',
      'wow',
      'nice',
      'ما يخالف',
      'مايخالف',
      'ما عليه',
      'ماعليه',
      'لا باس',
      'مو مشكله',
      'عادي',
    ],
  ),
  (SocialAct.no, ['لا', 'لا شكرا', 'لا مشكور', 'no', 'no thanks']),
];

final RegExp _nonWord = RegExp(r'[^\p{L}\p{N}]+', unicode: true);
final RegExp _space = RegExp(r'\s+');

List<String> _splitWords(String folded) =>
    folded.split(_nonWord).where((w) => w.isNotEmpty).toList();

/// A word of the table as it is said to a woman (`her` on the web).
String _her(String w) => w
    .replaceFirstMapped(RegExp(r'^(انت|وانت|قصرت)$'), (m) => '${m[1]}ي')
    .replaceFirstMapped(RegExp(r'^(تسوي|شتسوي)$'), (m) => '${m[1]}ن')
    .replaceFirstMapped(RegExp(r'^(تقدر|تصبح|تقصر)$'), (m) => '${m[1]}ين')
    .replaceFirstMapped(RegExp(r'([^ي])ني$'), (m) => '${m[1]}يني');

/// A final «ك» that is no «you»: «اوك» is the nod.
final RegExp _notYou = RegExp(r'^(او|مبار|تبار)ك$');
final RegExp _finalKaf = RegExp(r'ك$');

/// Each phrase as said to a woman and to several (`saidTo` on the web): the
/// table holds what is said to a man, and the rest is read off it.
String _saidTo(String phrase, String you, [bool toHer = false]) => phrase
    .split(' ')
    .map(
      (w) => _notYou.hasMatch(w)
          ? w
          : (toHer ? _her(w) : w).replaceFirst(_finalKaf, you),
    )
    .join(' ');

/// Phrase (folded words, space-joined) → what it is. Later entries win, as
/// `Map#set` does on the web; a derived form never replaces a listed one.
final Map<String, SocialAct> _socialPhrases = () {
  final m = <String, SocialAct>{};
  for (final (act, phrases) in _social) {
    for (final p in phrases) {
      final k = _splitWords(normalise(p)).join(' ');
      m[k] = act;
      for (final v in [
        _saidTo(k, 'ج', true),
        _saidTo(k, 'تش', true),
        _saidTo(k, 'كم'),
      ]) {
        m.putIfAbsent(v, () => act);
      }
    }
  }
  return m;
}();
final int _longestPhrase = _socialPhrases.keys
    .map((k) => k.split(' ').length)
    .reduce((a, b) => a > b ? a : b);

/// Said to a person, around anything: «يا سالم», «والله», «لو سمحت».
final Set<String> _vocative = _fold(const [
  'يا', 'سالم', 'شوق', 'اخوي', 'اختي', 'حبيبي', 'حبيبتي', 'والله', 'بالله', //
  'الله', 'يلا', 'يالله', 'طال', 'عمرك', 'لو', 'سمحت', 'سمحتي', 'بليز', //
  'please', 'sir', 'تكفى', 'تكفين', 'ياخي', 'يالغالي', 'الغالي', 'الغاليه',
]);

/// Said to a person only when the rest of the message is (`AROUND`).
final Set<String> _around = _fold(const [
  'انت',
  'انتي',
  'انا',
  'لي',
  'عيل',
  'man',
]);

/// Two words that are one thing, never a word of address and the rest
/// (`ONE_THING` on the web): «شارع سالم», «مكان حلو».
final RegExp _oneThing = RegExp(
  r'^(شارع|قصر|متحف) (سالم|السلام|سلام)$|^سالم (المبارك|مبارك)$|^(مكان|شي) (حلو|زين)$',
);
const Set<SocialAct> _openers = {
  SocialAct.salam,
  SocialAct.greet,
  SocialAct.morning,
  SocialAct.evening,
};

/// Taken off the front or the back of a question without a word said back.
const Set<SocialAct> _silent = {SocialAct.thanks, SocialAct.afia, SocialAct.ok};

/// When a message is several of these, the one that is answered.
const List<SocialAct> _priority = [
  SocialAct.notShouq,
  SocialAct.who,
  SocialAct.help,
  SocialAct.how,
  SocialAct.bye,
  SocialAct.afia,
  SocialAct.thanks,
  SocialAct.no,
  SocialAct.ok,
  SocialAct.salam,
  SocialAct.morning,
  SocialAct.evening,
  SocialAct.greet,
];

/// The social phrase starting at [i], longest first.
(SocialAct, int)? _phraseAt(List<String> words, int i) {
  final most = words.length - i;
  for (
    var len = _longestPhrase < most ? _longestPhrase : most;
    len >= 1;
    len--
  ) {
    final act = _socialPhrases[words.sublist(i, i + len).join(' ')];
    if (act != null) return (act, len);
  }
  return null;
}

/// The social phrase ending at [j] (exclusive), longest first.
(SocialAct, int)? _phraseBefore(List<String> words, int j, int from) {
  final most = j - from;
  for (
    var len = _longestPhrase < most ? _longestPhrase : most;
    len >= 1;
    len--
  ) {
    final act = _socialPhrases[words.sublist(j - len, j).join(' ')];
    if (act != null) return (act, len);
  }
  return null;
}

/// Only greetings, thanks and «تمام» are taken off a message that goes on
/// to say something else — «لا أبي شي مو غالي» is not a «no».
bool _peelable(List<SocialAct> acts) =>
    acts.every((a) => _openers.contains(a) || _silent.contains(a));

/// What is said to a person at the front and the back of a message, and
/// where the message itself starts and ends ([i], [j] — exclusive). Every act
/// is noted; the caller decides what to take off (`socialFrame` on the web).
({List<SocialAct> lead, List<SocialAct> trail, int i, int j}) socialFrame(
  List<String> w,
) {
  final all = _frame(w, true);
  return all.i >= all.j ? all : _frame(w, false);
}

({List<SocialAct> lead, List<SocialAct> trail, int i, int j}) _frame(
  List<String> w,
  bool around,
) {
  bool address(String x) =>
      _vocative.contains(x) || (around && _around.contains(x));
  // `${w[i + 1]}` past the end is «undefined» on the web: no match either way.
  String pair(int a) => '${w[a]} ${a + 1 < w.length ? w[a + 1] : 'undefined'}';
  final lead = <SocialAct>[];
  var i = 0;
  while (i < w.length) {
    final p = _phraseAt(w, i);
    // A word said to a person gives way to the phrase after it when that
    // reads more of the message («انت شنو تسوين»).
    final after = p != null && p.$2 > 1 && address(w[i])
        ? _phraseAt(w, i + 1)
        : null;
    if (p != null && !(after != null && after.$2 >= p.$2)) {
      lead.add(p.$1);
      i += p.$2;
    } else if (address(w[i]) && !_oneThing.hasMatch(pair(i))) {
      i += 1;
    } else {
      break;
    }
  }
  final trail = <SocialAct>[];
  var j = w.length;
  while (j > i) {
    final p = _phraseBefore(w, j, i);
    if (j - 1 > i &&
        (p == null || p.$2 == 1) &&
        _oneThing.hasMatch(pair(j - 2))) {
      break;
    }
    if (p != null) {
      trail.insert(0, p.$1);
      j -= p.$2;
    } else if (address(w[j - 1])) {
      j -= 1;
    } else {
      break;
    }
  }
  return (lead: lead, trail: trail, i: i, j: j);
}

/// Of several acts in one message, the one that is answered, and the
/// greeting that opens it when the act is one a greeting goes with
/// (`socialAct` on the web).
({SocialAct act, SocialAct? opener}) socialAct(List<SocialAct> acts) {
  // «يا سالم» alone — a vocative with nothing said: a hello.
  if (acts.isEmpty) return (act: SocialAct.greet, opener: null);
  final act = _priority.firstWhere(acts.contains);
  final greeting = acts.where(_openers.contains).firstOrNull;
  const withGreeting = {
    SocialAct.how,
    SocialAct.who,
    SocialAct.help,
    SocialAct.notShouq,
  };
  return greeting != null &&
          !_openers.contains(act) &&
          withGreeting.contains(act)
      ? (act: act, opener: greeting)
      : (act: act, opener: null);
}

/// A message read for what is said to a person: all of it ([social]), or a
/// greeting in front of a question ([opener], with the question left in the
/// visitor's own spelling as [rest]), or nothing of the kind (`readSocial` on
/// the web). The chat and the search screen both read a message this way
/// first.
({({SocialAct act, SocialAct? opener})? social, SocialAct? opener, String rest})
readSocial(String message) {
  final text = message.trim();
  final parsed = _wordsOf(text);
  final words = parsed.words;
  final units = parsed.units;
  if (words.isEmpty) return (social: null, opener: null, rest: text);
  final w = [for (final x in words) x.w];
  final frame = socialFrame(w);
  var lead = frame.lead;
  final trail = frame.trail;
  var i = frame.i;
  var j = frame.j;
  if (i >= j) {
    return (social: socialAct([...lead, ...trail]), opener: null, rest: '');
  }
  if (!_peelable(lead)) {
    i = 0;
    lead = const [];
  }
  if (!_peelable(trail)) j = w.length;
  if (i == 0 && j == w.length) return (social: null, opener: null, rest: text);
  final keptUnits = {for (final x in words.sublist(i, j)) x.unit};
  final rest = [
    for (var u = 0; u < units.length; u++)
      if (keptUnits.contains(u)) units[u],
  ].join(' ');
  final opener = lead.where(_openers.contains).firstOrNull;
  return (
    social: null,
    opener: opener != null && i > 0 ? opener : null,
    rest: rest,
  );
}

/// A folded word and the typed unit it came from, so the part of a question
/// left after its greeting is handed on in the visitor's own spelling.
typedef _Word = ({String w, int unit});

({List<_Word> words, List<String> units}) _wordsOf(String message) {
  final units = message.split(_space).where((u) => u.isNotEmpty).toList();
  final words = <_Word>[
    for (var unit = 0; unit < units.length; unit++)
      for (final w in _splitWords(normalise(units[unit]))) (w: w, unit: unit),
  ];
  return (words: words, units: units);
}

bool _known(String w) =>
    _filler.contains(w) ||
    _more.contains(w) ||
    _where.contains(w) ||
    _refiners.contains(w) ||
    _ordinals.containsKey(w) ||
    _last.contains(w) ||
    _best.contains(w) ||
    _price.contains(w) ||
    _near.contains(w) ||
    _countAsk.contains(w) ||
    _countNoun.contains(w) ||
    _wrong.contains(w) ||
    _notThis.contains(w) ||
    _next.contains(w) ||
    _prev.contains(w) ||
    _facts.contains(w) ||
    _factFiller.contains(w) ||
    _then.contains(w) ||
    _nearIt.contains(w) ||
    _constrain.contains(w) ||
    _complaint.contains(w) ||
    _far.contains(w);

/// A folded word as the lists spell it: itself when known, its alias, or the
/// known word under one clitic (`canon` on the web).
String _canon(String w) {
  if (_known(w)) return w;
  final alias = _alias[w];
  if (alias != null) return alias;
  for (final p in _clitics) {
    if (w.length - p.length < 2 || !w.startsWith(p)) continue;
    final bare = w.substring(p.length);
    if (_known(bare)) return bare;
    final a = _alias[bare];
    if (a != null) return a;
  }
  return w;
}

final String _secondAnother = normalise('ثاني');
final String _second = normalise('الثاني');
final String _one = normalise('واحد');

/// «رقم اثنين» is «رقم ٢»; «ثاني واحد» is the second one (`positions`).
List<String> _positions(List<String> ws) => [
  for (var k = 0; k < ws.length; k++)
    k > 0 && ws[k - 1] == _raqm && _cardinal.containsKey(ws[k])
        ? _cardinal[ws[k]]!
        : ws[k] == _secondAnother && k + 1 < ws.length && ws[k + 1] == _one
        ? _second
        : ws[k],
];

/// The words of a message, folded, each as the lists spell it.
List<String> _words(String message) =>
    _splitWords(normalise(message)).map(_canon).toList();

/// Things the guide does not hold about a place (`FACTS` on the web).
final Set<String> _facts = _fold(const [
  'يفتح', 'يفتحون', 'تفتح', 'يسكر', 'يسكرون', 'تسكر', 'دوام', 'الدوام', //
  'دوامه', 'دوامهم', 'ساعات', 'حجز', 'الحجز', 'احجز', 'تحجز', 'نحجز', //
  'حجوزات', 'مواقف', 'باركنج', 'رقمه', 'رقمها', 'رقمهم', 'تلفون', 'تلفونه', //
  'تلفونهم',
]);
final Set<String> _factFiller = _fold(const [
  'متى', 'اقدر', 'نقدر', 'تقدر', 'يبيله', 'يبي', 'يبيلها', 'لهم', 'له', //
  'لها', 'الساعه', 'ساعه', 'كم',
]);

/// «وبعدين؟», «وعقبها؟» — what next.
final Set<String> _then = _fold(const ['بعدين', 'عقبها', 'عقب', 'عقبه']);

/// «قريب منه», «حواليه» — near the place on screen.
final Set<String> _nearIt = _fold(const [
  'منه', 'منها', 'حواليه', 'حواليها', 'جنبه', 'جنبها', 'يمه', 'يمها', //
]);

/// «بدون شيشة» — a constraint, never a «no» to the answer.
final Set<String> _constrain = _fold(const ['بدون', 'بلا']);

/// «شيل», «اشطب», «احذف»: take something said off the question.
final Set<String> _unsay = _fold(const ['شيل', 'اشطب', 'احذف']);
final Set<String> _withoutThing = _fold(const [
  'شيشه', 'زحمه', 'ناس', 'دخان', 'تدخين', 'حجز', 'موسيقى', 'اغاني', 'اطفال', //
  'عيال',
]);
final String _otherThan = normalise('غير');

/// «غالي علي», «وايد غالي» — a complaint, read as «أرخص».
final Set<String> _complaint = _fold(const [
  'علي', 'علينا', 'وايد', 'مره', 'حيل', 'كلهم', 'كلها', //
]);

/// «بعيد», «كم يبعد؟» — the screen does not know where anyone is.
final Set<String> _far = _fold(const ['بعيد', 'بعيده', 'يبعد', 'تبعد', 'far']);

/// A word before an area that only points at it: «صوب السالمية».
final Set<String> _areaLead = _fold(const [
  'صوب', 'جهه', 'عند', 'يم', 'منطقه', 'وسط', 'حوالين', 'near', 'in', //
]);
final Set<String> _guide = _fold(const ['عندك', 'عندكم', 'بالكل']);
final Set<String> _dearPlural = _fold(const ['غاليين', 'غالين']);
final String _cheaper = normalise('ارخص');
final String _after = normalise('بعد');

/// The question a «وبعدين؟» asks: where to go now.
const String _goOut = 'وين نروح';
final Set<String> _company = _fold(kCompanyWords);
final Set<String> _kinds = _fold(const [
  'سوق', 'اسواق', 'مول', 'مجمع', 'مطعم', 'مطاعم', 'مقاهي', 'كافيهات', //
  'كافيه', 'قهوه', 'شاطئ', 'بحر', 'متحف', 'مركز', 'بيت', 'حديقه', 'برج', //
  'ابراج', 'جزيره', 'شارع', 'قصر', 'مسجد', 'مدينه', 'منتزه', 'سمك',
]);
final Set<String> _dearAsk = _fold(const [
  'غالي', 'غاليه', 'فخم', 'راقي', 'اغلي', 'افخم', //
]);
final Set<String> _asking = _fold(const [
  'شنو', 'شو', 'ايش', 'وش', 'ابي', 'ابغى', 'ابا', 'نبي', 'بغيت', 'عطني', //
  'عطيني', 'وريني', 'عندك', 'عندكم', 'فيه',
]);
final Set<String> _soft = _fold(const [
  'مع', 'شوي', 'شويه', 'من', 'منهم', 'منها', 'نفس', 'الشي', //
]);
final Map<String, String> _areaAlias = {
  for (final w in const ['الراي', 'راي']) normalise(w): normalise('الري'),
};

/// The longest reply that is read as a follow-up rather than a question.
const int _short = 4;

final RegExp _gluedParticle = RegExp(r'^(?:وبال|بال|لل|وال|و|ب|ل)(.+)$');

/// A catalogue area named by the whole of [core] — «السالمية», «بحولي»,
/// «صوب السالمية», «الراي», «salmiya» — as the catalogue spells it, or null.
String? _areaNamed(List<String> core, Map<String, String>? areas) {
  if (areas == null || core.isEmpty) return null;
  final said = _areaLead.contains(core[0]) && core.length > 1
      ? core.sublist(1)
      : core;
  if (said.length > 3) return null;
  final joined = said.map((w) => _areaAlias[w] ?? w).join(' ');
  final tries = [joined];
  // «بالسالمية», «لحولي», «وحولي» — a particle glued to the first word.
  final m = _gluedParticle.firstMatch(joined);
  if (m != null) tries.addAll([m[1]!, 'ال${m[1]}']);
  // «سالمية» for «السالمية», «الشرق» for «شرق».
  tries.add('ال$joined');
  if (joined.startsWith('ال')) tries.add(joined.substring(2));
  for (final t in tries) {
    final hit = areas[_areaAlias[t] ?? t];
    if (hit != null) return hit;
  }
  return null;
}

final RegExp _alPrefix = RegExp('^al[ -]');

/// The catalogue's areas, folded → as written, for [readFollowUp]. A [Place]
/// row carries its English name, which is read too (`areaIndex` on the web).
Map<String, String> areaIndex(Iterable<Object> rows) {
  final map = <String, String>{};
  for (final row in rows) {
    final ar = row is Place ? row.areaAr : row as String;
    map[_splitWords(normalise(ar)).join(' ')] = ar;
    if (row is Place && row.area.isNotEmpty) {
      final en = _splitWords(normalise(row.area)).join(' ');
      map.putIfAbsent(en, () => ar);
      map.putIfAbsent(en.replaceFirst(_alPrefix, ''), () => ar);
    }
  }
  return map;
}

/// What the chat knows of a place on screen: its name's words (without «ال»)
/// and its area (`OnScreen` on the web).
typedef OnScreen = Map<String, ({List<String> name, String area})>;
String _bareWord(String w) =>
    w.startsWith('ال') && w.length > 3 ? w.substring(2) : w;
OnScreen onScreenIndex(Iterable<Place> rows) => {
  for (final p in rows)
    p.slug: (
      name: _splitWords(normalise(p.nameAr)).map(_bareWord).toList(),
      area: p.areaAr,
    ),
};

/// Words of a question taken out when another ask replaces it.
final List<(Set<String>, Set<String>)> _askGroups = [
  (
    _fold(const ['رخيص', 'رخيصه', 'ارخص', 'اقتصادي', 'ميزانيه', 'بلاش']),
    _fold(const ['غالي', 'غاليه', 'فخم', 'راقي']),
  ),
  (
    _fold(const ['داخلي', 'داخل', 'مكيف', 'مكيفه', 'مسكر']),
    _fold(const ['برا', 'بره', 'خارجي', 'مكشوف']),
  ),
  (_fold(const ['هادي', 'هادئ', 'هاديه', 'رايق']), _fold(const ['زحمه'])),
];

/// The parts of the day: one said replaces another.
final List<Set<String>> _dayParts = [
  _fold(const ['الصبح', 'صبح', 'فطور', 'ريوق', 'بدري']),
  _fold(const ['الظهر', 'ظهر', 'غدا']),
  _fold(const ['العصر', 'عصر']),
  _fold(const [
    'ليل', 'بالليل', 'الليل', 'الليله', 'سهره', 'عشا', 'المغرب', 'مغرب', //
    'الغروب',
  ]),
];

/// How a place feels: left to the order ([fitFirst]), not a word to match.
final Set<String> _mood = _fold(const [
  'هادي', 'هادئ', 'هاديه', 'رايق', 'زحمه', 'فخم', 'غالي', 'رومانسي', 'حلو', //
  'زين',
]);

/// [query] with the units that say [drop] — or a catalogue area — taken out.
String _withoutWords(
  String query,
  bool Function(String) drop, [
  Map<String, String>? areas,
]) {
  final units = query.split(_space).where((u) => u.isNotEmpty).toList();
  final out = <String>[];
  List<String> f(String u) => _splitWords(normalise(u)).map(_canon).toList();
  for (var k = 0; k < units.length; k++) {
    if (areas != null &&
        k + 1 < units.length &&
        _areaNamed([...f(units[k]), ...f(units[k + 1])], areas) != null) {
      k++;
      continue;
    }
    final ws = f(units[k]);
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
  for (final (a, b) in _askGroups) {
    if (added.any(a.contains)) opposed.addAll(b);
    if (added.any(b.contains)) opposed.addAll(a);
  }
  for (final part in _dayParts) {
    if (added.any(part.contains)) {
      for (final o in _dayParts) {
        if (!identical(o, part)) opposed.addAll(o);
      }
    }
  }
  return opposed.isNotEmpty || areas != null
      ? _withoutWords(query, opposed.contains, areas)
      : query;
}

FollowUp readFollowUp(
  String message,
  ChatContext? ctx, [
  String? active,
  Map<String, String>? areas,
  OnScreen? screen,
]) {
  final text = message.trim();
  final parsed = _wordsOf(text);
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
  final w = [for (final x in all) x.w];
  final frame = socialFrame(w);
  final lead = frame.lead;
  final trail = frame.trail;
  var i = frame.i;
  var j = frame.j;

  // All of it is said to a person: answer that, and read nothing else.
  if (i >= j) {
    final a = socialAct([...lead, ...trail]);
    return FollowUp._(FollowUpKind.social, act: a.act, opener: a.opener);
  }
  // A greeting in front of a question is answered first; a «who» or a goodbye
  // in front of one is not a greeting, and the message is read whole. A «لا»
  // in front is the «no» said before what is wanted instead — «لا، أبي مطعم»
  // — so it is taken off too and the rest is read.
  if (!lead.every(
    (a) => _openers.contains(a) || _silent.contains(a) || a == SocialAct.no,
  )) {
    i = 0;
  }
  if (!_peelable(trail)) j = w.length;
  final opener = lead.where(_openers.contains).firstOrNull;
  final from = i;
  FollowUp withOpener(FollowUp f) =>
      opener != null && from > 0 ? f._withOpener(opener) : f;

  // «ما فيه…؟», «ما عندك…؟» — a question about what there is: its «ما» says
  // nothing.
  final framed = all.sublist(i, j);
  final kept = [
    for (var k = 0; k < framed.length; k++)
      if (!(_canon(framed[k].w) == _ma &&
          k + 1 < framed.length &&
          _thereIs.contains(_canon(framed[k + 1].w))))
        framed[k],
  ];
  // The question as typed, without the greeting: every typed unit with a word
  // left in it.
  final keptUnits = {for (final x in kept) x.unit};
  final rest = i == 0 && j == w.length && kept.length == all.length
      ? text
      : [
          for (var u = 0; u < units.length; u++)
            if (keptUnits.contains(u)) units[u],
        ].join(' ');
  final restWords = _positions([for (final x in kept) _canon(x.w)]);
  // A word read through its spelling (an alias, a clitic) is handed on as
  // the lists spell it.
  var respelt = false;
  for (var k = 0; k < restWords.length; k++) {
    if (restWords[k] != kept[k].w) respelt = true;
  }
  final core = restWords.where((x) => !_filler.contains(x)).toList();
  final asNew = withOpener(FollowUp._(FollowUpKind.newQuestion, query: rest));
  final remembers = ctx != null && ctx.shown.isNotEmpty;
  final pointed = ctx != null && active != null && ctx.shown.contains(active)
      ? active
      : null;

  // How many: «كم مكان فيه؟», «عددهم كم؟» — the last answer's, or the
  // catalogue's with nothing on screen; «عندكم» or «بالكل» asks about the
  // guide. «كم سعره؟» is not one.
  if (restWords.any(_countAsk.contains) &&
      restWords.any(_countNoun.contains) &&
      restWords.every(
        (x) =>
            _countAsk.contains(x) ||
            _countNoun.contains(x) ||
            _countWords.contains(x) ||
            _filler.contains(x),
      )) {
    final guide = restWords.any(_guide.contains);
    return withOpener(FollowUp._(FollowUpKind.count, all: guide));
  }

  // «بعيد», «كم يبعد؟» — the area is asked, as for «قريب مني».
  if (remembers &&
      core.any(_far.contains) &&
      core.every(
        (x) => _far.contains(x) || _negators.contains(x) || _price.contains(x),
      )) {
    return withOpener(const FollowUp._(FollowUpKind.ask, what: AskWhat.area));
  }

  // A complaint about the price — «غالي علي», «كلهم غاليين» — is «أرخص».
  if (remembers &&
      restWords.length <= _short &&
      restWords.any((x) => _dear.contains(x) || _dearPlural.contains(x)) &&
      (restWords.any(_complaint.contains) ||
          restWords.any(_dearPlural.contains)) &&
      restWords.every(
        (x) =>
            _dear.contains(x) ||
            _dearPlural.contains(x) ||
            _complaint.contains(x) ||
            _filler.contains(x),
      )) {
    const added = 'أرخص';
    return withOpener(
      FollowUp._(
        FollowUpKind.refine,
        query: '${_replacingAsks(ctx.query, [_cheaper])} $added',
        added: added,
      ),
    );
  }

  // «شيل السالمية»: the area comes off the question, and the rest is asked
  // again (the web's note).
  if (remembers && restWords.length >= 2 && _unsay.contains(restWords.first)) {
    final named = _areaNamed(
      restWords.skip(1).where((x) => !_filler.contains(x)).toList(),
      areas,
    );
    final base = named == null
        ? ''
        : _withoutWords(ctx.query, (_) => false, areas).trim();
    if (named != null && base.isNotEmpty && base != ctx.query.trim()) {
      return withOpener(FollowUp._(FollowUpKind.newQuestion, query: base));
    }
  }

  // A constraint, not a «no» to the answer: «بدون شيشة», «مو بالسالمية»,
  // «غير المارينا». A «غير» before the topic itself is a «no».
  if (remembers && restWords.length <= _short + 2) {
    final askedWords = _words(ctx.query).map(_bareWord).toSet();
    final at = restWords.indexWhere(
      (x) => _constrain.contains(x) || x == _otherThan || _negators.contains(x),
    );
    final after = at < 0
        ? const <String>[]
        : restWords
              .sublist(at + 1)
              .where((x) => !_filler.contains(x) && !_want.contains(x))
              .toList();
    bool said(String x) => !_known(x) || _refiners.contains(x);
    if (at >= 0 && after.isNotEmpty) {
      final head = restWords[at];
      final aboutArea = _areaNamed(after, areas) != null;
      final onTopic = after.any(
        (x) => askedWords.any(
          (a) => a.contains(_bareWord(x)) || _bareWord(x).contains(a),
        ),
      );
      final constraint =
          (_constrain.contains(head) &&
              !onTopic &&
              after.every(
                (x) =>
                    _withoutThing.contains(x) || _areaNamed([x], areas) != null,
              )) ||
          ((_negators.contains(head) || head == _otherThan) && aboutArea) ||
          (head == _otherThan &&
              !onTopic &&
              after.every(said) &&
              !after.every(_more.contains));
      if (constraint) {
        return withOpener(
          FollowUp._(
            FollowUpKind.refine,
            query: '${ctx.query} $rest',
            added: rest,
          ),
        );
      }
      if (head == _otherThan && onTopic) {
        return withOpener(const FollowUp._(FollowUpKind.reject));
      }
    }
  }

  // A «no» to the answer: «مو هذي», «ما عجبني», «ما أبي بحر», «غلط». The
  // answer stays and he asks what instead; with nothing on screen, what about.
  final negation = restWords.length <= _short + 2
      ? _readNegation(restWords)
      : (kind: 'none', words: const <String>[]);
  final wrong =
      core.any(_wrong.contains) &&
      core.every((x) => _wrong.contains(x) || _notThis.contains(x));
  if (negation.kind == 'reject' || wrong) {
    return withOpener(
      remembers
          ? const FollowUp._(FollowUpKind.reject)
          : const FollowUp._(FollowUpKind.ask, what: AskWhat.subject),
    );
  }
  // «مو برا» is «داخلي», «ما أبي مكان زحمة» is «هادي» — the opposite, asked
  // for. Narrowed by the words themselves, «مو برا» went to the outdoors.
  if (negation.kind == 'swap') {
    final said = negation.words
        .where((x) => !_filler.contains(x) && !_more.contains(x))
        .toList();
    final narrowing = said.where((x) => !_negators.contains(x)).toList();
    if (narrowing.isNotEmpty &&
        said.length <= _short &&
        narrowing.every(_refiners.contains)) {
      final added = said.join(' ');
      return withOpener(
        remembers
            ? FollowUp._(
                FollowUpKind.refine,
                query: '${_replacingAsks(ctx.query, said)} $added',
                added: added,
              )
            : FollowUp._(FollowUpKind.newQuestion, query: added),
      );
    }
  }

  // «قريب منه», «مطعم قريب منه» — near the place pointed at: the rest of the
  // question, in that place's area.
  if (remembers &&
      screen != null &&
      core.any(_nearIt.contains) &&
      restWords.length <= _short + 2) {
    final there = screen[pointed ?? ctx.shown.first]?.area;
    if (there != null) {
      bool near(String x) => _near.contains(x) || _nearIt.contains(x);
      final topicUnits = <int>[];
      for (final x in kept) {
        final c = _canon(x.w);
        if (near(c) || _filler.contains(c) || _where.contains(c)) continue;
        if (!topicUnits.contains(x.unit)) topicUnits.add(x.unit);
      }
      final said = [for (final u in topicUnits) units[u]].join(' ');
      return withOpener(
        FollowUp._(
          FollowUpKind.newQuestion,
          query: said.isNotEmpty ? '$said $there' : there,
        ),
      );
    }
  }

  // «قريب مني» — there is nothing on this screen to be near to.
  if (core.any(_near.contains) &&
      core.every(
        (x) =>
            _near.contains(x) ||
            _nearFiller.contains(x) ||
            _where.contains(x) ||
            _more.contains(x) ||
            _ordinalFiller.contains(x),
      )) {
    return withOpener(const FollowUp._(FollowUpKind.ask, what: AskWhat.area));
  }

  // A follow-up with nothing to follow: «غيره», «وين بالضبط؟», «الثاني» as the
  // first thing said, or after a question that found nothing. «وين» alone is
  // not one — «وين نروح» is the commonest question there is.
  bool followOnly(String x) =>
      _more.contains(x) ||
      x == _after ||
      _where.contains(x) ||
      _ordinals.containsKey(x) ||
      _ordinalFiller.contains(x) ||
      _last.contains(x) ||
      _best.contains(x) ||
      _price.contains(x) ||
      _next.contains(x) ||
      _prev.contains(x) ||
      _facts.contains(x) ||
      _factFiller.contains(x);
  bool followWord(String x) =>
      _more.contains(x) ||
      x == _after ||
      (_where.contains(x) && x != _whereAlone) ||
      _ordinals.containsKey(x) ||
      _last.contains(x) ||
      _best.contains(x) ||
      _price.contains(x) ||
      _next.contains(x) ||
      _prev.contains(x) ||
      _facts.contains(x);
  if (!remembers) {
    if (core.isNotEmpty && core.every(followOnly) && core.any(followWord)) {
      return withOpener(
        const FollowUp._(FollowUpKind.ask, what: AskWhat.subject),
      );
    }
    // «غيره أرخص» with nothing before it is «أرخص»: there is no «غيره» to give.
    if (core.any(_more.contains) && !core.every(_more.contains)) {
      final units2 = {
        for (final x in kept)
          if (!_more.contains(_canon(x.w))) x.unit,
      };
      return withOpener(
        FollowUp._(
          FollowUpKind.newQuestion,
          query: [
            for (var u = 0; u < units.length; u++)
              if (units2.contains(u)) units[u],
          ].join(' '),
        ),
      );
    }
    return asNew;
  }
  if (restWords.length > _short + 2) return asNew;

  // «هذا», «ايه هذا» under an answer: a nod, never a search of the filler
  // word — but not «شنو هذا؟», «وريني», «أي شي».
  if (core.isEmpty &&
      restWords.any(_notThis.contains) &&
      !restWords.any(_asking.contains)) {
    return withOpener(const FollowUp._(FollowUpKind.social, act: SocialAct.ok));
  }
  // «بعد؟», «عطني بعد» — «غيره».
  if (core.isNotEmpty && core.every((x) => x == _after)) {
    return withOpener(const FollowUp._(FollowUpKind.more));
  }
  // «وبعدين؟», «وعقبها وين نروح؟» — the next stop: a new wish to go out.
  if (core.any(_then.contains) &&
      core.every(
        (x) =>
            _then.contains(x) ||
            x == _whereAlone ||
            _ordinalFiller.contains(x) ||
            _want.contains(x),
      )) {
    return withOpener(
      const FollowUp._(FollowUpKind.newQuestion, query: _goOut),
    );
  }

  // A question about a fact the guide does not hold — «متى يفتح؟», «يبيله
  // حجز؟», «متى يفتح الثالث؟» — is about the place named, the one pointed at,
  // or the first. The list stays.
  if (core.any(_facts.contains) &&
      core.every(
        (x) =>
            _facts.contains(x) ||
            _factFiller.contains(x) ||
            _ordinals.containsKey(x) ||
            _ordinalFiller.contains(x),
      )) {
    final named = [
      for (final x in core)
        if (_ordinals.containsKey(x)) _ordinals[x]!,
    ];
    final at = named.isEmpty ? null : named.reduce((a, b) => a < b ? a : b);
    if (at != null && at >= ctx.shown.length) {
      return withOpener(FollowUp._(FollowUpKind.beyond, at: at + 1));
    }
    final slug = at != null ? ctx.shown[at] : (pointed ?? ctx.shown.first);
    return withOpener(FollowUp._(FollowUpKind.pick, slug: slug, facts: true));
  }

  // A position on screen: «الثاني», «رقم ٢», «الأخير», «أحسن واحد», «اللي
  // بعده» — and where it is, when that is what was asked: «وين الثاني؟». A
  // position past the end of what is on screen is [FollowUpKind.beyond].
  bool positional(String x) =>
      _ordinals.containsKey(x) ||
      _ordinalFiller.contains(x) ||
      _last.contains(x) ||
      _best.contains(x) ||
      _where.contains(x) ||
      _price.contains(x) ||
      _next.contains(x) ||
      _prev.contains(x);
  final price = core.any(_price.contains);
  if (core.isNotEmpty && core.every(positional)) {
    // Two positions — «الأول ولا الثاني؟» — the earlier is the pick.
    final named = [
      for (final x in core)
        if (_ordinals.containsKey(x)) _ordinals[x]!,
    ];
    var at = named.isEmpty ? null : named.reduce((a, b) => a < b ? a : b);
    final fromAt = pointed != null ? ctx.shown.indexOf(pointed) : 0;
    if (at == null && core.any(_next.contains)) at = fromAt + 1;
    if (at == null && core.any(_prev.contains)) {
      at = fromAt - 1 < 0 ? 0 : fromAt - 1;
    }
    if (at != null && at >= ctx.shown.length) {
      return withOpener(FollowUp._(FollowUpKind.beyond, at: at + 1));
    }
    final String? slug = at != null
        ? ctx.shown[at]
        : core.any(_last.contains)
        ? ctx.shown.last
        : core.any(_best.contains)
        ? ctx.shown.first
        : null;
    if (slug != null) {
      return withOpener(
        core.any(_where.contains)
            ? FollowUp._(FollowUpKind.where, slug: slug)
            : FollowUp._(FollowUpKind.pick, slug: slug, price: price),
      );
    }
  }

  // «كم سعره؟» — the place being pointed at, or the first.
  if (core.isNotEmpty &&
      core.any(_price.contains) &&
      core.every((x) => _price.contains(x) || _where.contains(x))) {
    return withOpener(
      FollowUp._(
        FollowUpKind.pick,
        slug: pointed ?? ctx.shown.first,
        price: true,
      ),
    );
  }

  // Where — and only where: «وين بالضبط؟» is a follow-up, «وين أتعشى» is not.
  if (core.isNotEmpty && core.every(_where.contains)) {
    return withOpener(
      FollowUp._(FollowUpKind.where, slug: pointed ?? ctx.shown.first),
    );
  }

  // «غيره», «شي ثاني», «غير هذا» — and a bare «ثاني» is «another».
  if (core.isNotEmpty &&
      core.any(_more.contains) &&
      core.every((x) => _more.contains(x) || _notThis.contains(x))) {
    return withOpener(const FollowUp._(FollowUpKind.more));
  }

  // A narrowing of the hour's picks asks the whole guide: the picks are eight
  // places, and narrowing inside them found a souq for children.
  final topicless =
      isTopicless(ctx.query) || isTopicless(_replacingAsks(ctx.query, core));

  // Narrowing: short, and every word one that narrows. A negator narrows
  // nothing by itself: it travels with the word it negates.
  final refining = core.where((x) => !_more.contains(x)).toList();
  final narrowing = refining
      .where((x) => !_negators.contains(x) && x != _after)
      .toList();
  if (narrowing.isNotEmpty &&
      refining.length <= _short &&
      narrowing.every(_refiners.contains)) {
    // The soft words — «شوي», «مع» — are left out of what is added.
    final asTyped =
        core.length == refining.length &&
        !respelt &&
        !restWords.any(_soft.contains);
    final added = asTyped ? rest : refining.join(' ');
    final query = '${_replacingAsks(ctx.query, refining)} $added';
    if (topicless) {
      return withOpener(FollowUp._(FollowUpKind.newQuestion, query: query));
    }
    return withOpener(
      FollowUp._(FollowUpKind.refine, query: query, added: added),
    );
  }

  // A place on screen named by a word of its name — «شرق» under souqs — is
  // that place. A kind of place is not a name.
  if (screen != null) {
    final said = [
      for (final x in core)
        if (!_where.contains(x) && !_price.contains(x)) _bareWord(x),
    ];
    final hits = said.isNotEmpty && !said.any(_kinds.contains)
        ? [
            for (final s in ctx.shown)
              if (screen[s] case final row? when said.every(row.name.contains))
                s,
          ]
        : const <String>[];
    if (hits.length == 1) {
      final slug = hits.first;
      if (core.any(_where.contains)) {
        return withOpener(FollowUp._(FollowUpKind.where, slug: slug));
      }
      return withOpener(
        FollowUp._(FollowUpKind.pick, slug: slug, price: price),
      );
    }
  }

  // An area: the last answer, there. An area replaces one said before.
  final area = _areaNamed(core, areas);
  if (area != null) {
    final base = _withoutWords(ctx.query, (_) => false, areas);
    final query = '$base $area'.trim();
    if (topicless) {
      return withOpener(FollowUp._(FollowUpKind.newQuestion, query: query));
    }
    return withOpener(
      FollowUp._(FollowUpKind.refine, query: query, added: rest, area: area),
    );
  }

  // An area said first is kept for the topic that follows: «السالمية» then
  // «قهوة» is coffee there.
  final before = _words(ctx.query)
      .where(
        (x) => !_filler.contains(x) && !_want.contains(x) && x != _whereAlone,
      )
      .toList();
  final first = _areaNamed(before, areas);
  if (first != null && !core.any((x) => _areaNamed([x], areas) != null)) {
    return withOpener(
      FollowUp._(FollowUpKind.newQuestion, query: '$rest $first'),
    );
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
            !_filler.contains(x) &&
            !_negators.contains(x) &&
            !_company.contains(x) &&
            !_more.contains(x) &&
            x != _after &&
            !_mood.contains(x),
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
            !_filler.contains(x) &&
            !_negators.contains(x) &&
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
  if (!asks.cheap && _words(added).any(_dearAsk.contains)) {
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
String whereLine(Place p) {
  final name = ' ${_splitWords(normalise(p.nameAr)).join(' ')} ';
  final area = ' ${_splitWords(normalise(p.areaAr)).join(' ')} ';
  return name.contains(area) ? '${p.nameAr}.' : '${p.nameAr} — ${p.areaAr}.';
}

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
  bool has(List<String> w) => w.any((x) => asked.contains(normalise(x)));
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
