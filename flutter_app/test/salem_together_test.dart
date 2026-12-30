// «سالم، شوق، الطلعة والخريطة كلها وحدة» — the web's SalemChat.tsx (3
// October), mirrored. The free chat remembers its last answer; each answer is
// cards, a map of its own, a way to the full search and the share panel, all
// pointing at one place; the replies that would change it sit under the
// newest answer only; «وين بالضبط؟» is a map and the way there; the
// conversation survives leaving the screen; a question handed over is asked
// once as the visitor's own; and his replies can be read aloud in his voice.
import 'dart:ui' show Tristate;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/ai/config.dart';
import 'package:wain/ai/salem_transcript.dart';
import 'package:wain/ai/tools.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/data/answer_order.dart' show AnswerClock;
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/models.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/salem_followup.dart' show fitFirst, whereLine;
import 'package:wain/data/text_kit.dart'
    show countAr, kPlacesCount, kPriceLabel, toArabicDigits;
import 'package:wain/data/voice_lines.dart';
import 'package:wain/main.dart' show WainApp;
import 'package:wain/map/wain_map.dart';
import 'package:wain/screens/salem_screen.dart';
import 'package:wain/share/hangout.dart' show kChoiceMax;
import 'package:wain/share/hangout_panel.dart';
import 'package:wain/theme/colors.dart';
import 'package:wain/voice/voice_service.dart';
import 'package:wain/widgets/place_card.dart';

import 'support.dart';

/// Records what was said, and in whose voice.
class _RecVoice extends VoiceService {
  _RecVoice()
    : super(
        player: _NoPlayer(),
        tts: _NoTts(),
        persona: () => PersonaId.shouq,
        ttsUrl: '',
      );
  final said = <(List<String>, PersonaId?)>[];
  int stops = 0;

  @override
  Future<void> speak(List<SpeechPart> parts, {PersonaId? persona}) async =>
      said.add(([for (final p in parts) p.text], persona));

  @override
  Future<void> stop() async => stops++;
}

class _NoPlayer implements ClipPlayer {
  @override
  Future<bool> playBytes(Uint8List mp3) async => true;
  @override
  Future<int> playClips(List<Clip> clips) async => clips.length;
  @override
  Future<void> stop() async {}
}

class _NoTts implements TtsBackend {
  @override
  Future<void> speakLines(List<String> lines) async {}
  @override
  Future<void> stop() async {}
}

/// A January evening: no summer rule, so the chips are the web's own for it.
const AnswerClock _january8pm = (month: 0, hour: 20);
const AnswerClock _augustNoon = (month: 7, hour: 13);

late AppState _state;
late _RecVoice _voice;
late CallController _call;

Widget _host({String? q, String? from, AnswerClock clock = _january8pm}) {
  _state = AppState.ephemeral();
  _voice = _RecVoice();
  // His agent is unset, so his call is the free call — what the app ships — and
  // a tap places it with no consent sheet in between.
  final call = _call = testController(sessions: []);
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => SalemScreen(
          salemAgentId: '',
          initialQuery: q,
          handoffFrom: from,
          clock: () => clock,
        ),
      ),
      GoRoute(path: '/find', builder: (_, _) => const Text('the find screen')),
      GoRoute(
        path: '/search',
        builder: (_, s) => Text('search for ${s.uri.queryParameters['q']}'),
      ),
      GoRoute(
        path: '/places/:slug',
        builder: (_, s) => Text('place ${s.pathParameters['slug']}'),
      ),
    ],
  );
  return MultiProvider(
    providers: [
      ChangeNotifierProvider<AppState>.value(value: _state),
      ChangeNotifierProvider<CallController>.value(value: call),
      ChangeNotifierProvider<VoiceService>.value(value: _voice),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      builder: (context, w) =>
          Directionality(textDirection: TextDirection.rtl, child: w!),
    ),
  );
}

Future<void> _pump(
  WidgetTester t, {
  String? q,
  String? from,
  AnswerClock clock = _january8pm,
  Size size = const Size(390, 3200),
}) async {
  t.view.physicalSize = size * 2;
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
  await t.pumpWidget(_host(q: q, from: from, clock: clock));
  await t.pump();
  await t.pump(const Duration(milliseconds: 400));
  // A handed-over question is a search too, held behind «يدوّر عن…».
  await t.pump(kFreeBeat);
  await t.pump(const Duration(milliseconds: 400));
}

Future<void> _ask(WidgetTester t, String text) async {
  await t.enterText(find.byKey(const ValueKey('chat-input')), text);
  await t.testTextInput.receiveAction(TextInputAction.send);
  await t.pump();
  // A searched answer is held 0.4s behind «يدوّر عن…» (kFreeBeat), then the
  // map settles as it always did.
  await t.pump(kFreeBeat);
  await t.pump(const Duration(milliseconds: 400));
}

/// The newest of a kind of block: the transcript is a reversed list, so row 0
/// — built first — is the newest.
Finder _newest(String key) => find.byKey(ValueKey(key)).first;

/// The places an answer holds: the share panel's choices, which are the
/// rail's cards and the map's pins (the rail is lazy, so its off-screen cards
/// are not built to be read); and the first card, which is.
List<String> _railSlugs(WidgetTester t, Finder block) {
  // The cards are the answer; the map carries every one of them, and the
  // share panel offers the first five as choices (kChoiceMax, 3 October — a
  // longer row of times-by-place does not fit a phone), in the same order.
  // The rail is a lazy list, so only the first few cards exist as widgets;
  // the block's own `places` is the whole ordered answer. A private class,
  // reached by its name and a dynamic getter rather than exported for a test.
  final blockWidget = t.widget(
    find.ancestor(
      of: block,
      matching: find.byWidgetPredicate(
        (w) => w.runtimeType.toString() == '_PlacesResult',
      ),
    ),
  );
  final slugs = <String>[
    for (final p in ((blockWidget as dynamic).places as List).cast<Place>())
      p.slug,
  ];
  expect(slugs, isNotEmpty, reason: 'an answer has cards');
  final first = t
      .widgetList<PlaceCard>(
        find.descendant(of: block, matching: find.byType(PlaceCard)),
      )
      .first;
  expect(first.place.slug, slugs.first, reason: 'the rail leads with it');
  final choices = t
      .widget<ShareHangout>(
        find.descendant(of: block, matching: find.byType(ShareHangout)),
      )
      .choices;
  expect(
    [for (final p in choices ?? const <Place>[]) p.slug],
    slugs.take(kChoiceMax).toList(),
    reason:
        'the panel offers the first ${slugs.length > kChoiceMax ? kChoiceMax : slugs.length}',
  );
  final pins = {
    for (final m in t.widgetList<MapPin>(
      find.descendant(of: block, matching: find.byType(MapPin)),
    ))
      m.place.slug,
  };
  expect(pins, slugs.toSet(), reason: 'the map carries the same places');
  return slugs;
}

/// A pin's own tap, as a finger on its dot gives it — pins of the old town
/// overlap at this zoom, so a tap by position can land on a neighbour.
void _tapPin(WidgetTester t, Finder block, String slug) => t
    .widget<MapPin>(
      find.descendant(
        of: block,
        matching: find.byWidgetPredicate(
          (w) => w is MapPin && w.place.slug == slug,
        ),
      ),
    )
    .onTap();

bool _selected(WidgetTester t, Finder f) =>
    t.getSemantics(f).flagsCollection.isSelected == Tristate.isTrue;

void main() {
  // The chips are behind «غيّر» since 7 October; this file drives them.
  setUp(() => debugHangoutStartOpen = true);
  tearDown(() => debugHangoutStartOpen = false);

  setUp(() {
    debugTileUrl = '';
    SalemTranscript.instance.clear();
  });
  tearDown(() => debugTileUrl = null);

  testWidgets('an answer is the cards, a map of its own, the way to the full '
      'search, the share panel and the chips that would change it', (t) async {
    await _pump(t);
    await _ask(t, 'مطعم');
    final ranked = chatRanked('مطعم', searchIndex, kPlaces, _january8pm);
    final block = _newest('chat-places');
    expect(_railSlugs(t, block), ranked.take(8).toList());
    expect(
      find.descendant(
        of: block,
        matching: find.byKey(const ValueKey('chat-map')),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(of: block, matching: find.text(ChatCopy.seeAll)),
      findsOneWidget,
    );
    expect(
      find.descendant(of: block, matching: find.byType(ShareHangout)),
      findsOneWidget,
    );
    // The web's own buttons for «مطعم» on a January evening (buttonsFor,
    // the fixture's `suggest.buttons`): each one changes the list.
    for (final c in const ['أرخص', 'بالسالمية', 'على البحر', 'غيره']) {
      expect(find.byKey(ValueKey('chat-chip-$c')), findsOneWidget, reason: c);
    }
    expect(find.text(ChatCopy.followLabel), findsOneWidget);
    // And in August by day, «داخلي» is one of them.
    await t.pumpWidget(const SizedBox());
    SalemTranscript.instance.clear();
    await _pump(t, clock: _augustNoon);
    await _ask(t, 'مطعم');
    expect(find.byKey(const ValueKey('chat-chip-داخلي')), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('a chip is asked as the visitor\'s own words; «غيره» shows the '
      'next places, never the same ones; the chips move to the newest answer', (
    t,
  ) async {
    await _pump(t);
    await _ask(t, 'مطعم');
    final ranked = chatRanked('مطعم', searchIndex, kPlaces, _january8pm);
    await t.tap(find.byKey(const ValueKey('chat-chip-غيره')));
    await t.pump();
    await t.pump(kFreeBeat);
    await t.pump(const Duration(milliseconds: 400));
    expect(find.text('غيره'), findsWidgets, reason: 'his bubble');
    expect(find.textContaining(ChatCopy.moreIntro), findsOneWidget);
    expect(
      _railSlugs(t, _newest('chat-places')),
      ranked.skip(8).take(8).toList(),
    );
    expect(find.byKey(const ValueKey('chat-places')), findsNWidgets(2));
    expect(
      find.byKey(const ValueKey('chat-followups')),
      findsOneWidget,
      reason: 'under the newest answer only',
    );
    // Once every place has been shown, «غيره» says so.
    if (ranked.length <= 16) {
      await _ask(t, 'غيره');
      expect(find.text(ChatCopy.moreNone), findsOneWidget);
    }
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('«أرخص» narrows the last question rather than starting again, '
      'and keeps to the places that answer found', (t) async {
    await _pump(t);
    await _ask(t, 'مطعم');
    await _ask(t, 'أرخص');
    final had = chatRanked('مطعم', searchIndex, kPlaces, _january8pm).toSet();
    final narrowed = [
      for (final s in chatRanked(
        'مطعم أرخص',
        searchIndex,
        kPlaces,
        _january8pm,
      ))
        if (had.contains(s)) s,
    ];
    // The cheapest band of what it found goes first (`fitFirst`, the web's
    // U28): «عشا» → «أرخص» kept a dearer place on top under «أرخصها».
    final fit = fitFirst(narrowed.take(8).toList(), 'أرخص', (s) {
      final p = getPlace(s)!;
      return (priceLevel: p.priceLevel, setting: p.setting, tokens: const []);
    }, 'مطعم أرخص');
    final cheapest = [for (final s in narrowed.take(8)) getPlace(s)!.priceLevel]
        .reduce((a, b) => a < b ? a : b);
    expect(getPlace(fit.slugs.first)!.priceLevel, cheapest);
    expect(_railSlugs(t, _newest('chat-places')), fit.slugs);
    await t.pumpWidget(const SizedBox());
  });

  group('a narrowing that keeps the first place says so (15 October)', () {
    // «بحر» then «أرخص» answered «جرّب شاطئ المسيلة…» twice, word for word:
    // the top three were already the cheapest, every changed card sat below
    // the first screen, and the request read as ignored.
    List<String> replies(WidgetTester t) => [
      for (final w in t.widgetList<Text>(find.byType(Text)))
        if ((w.data ?? '').contains('جرّب')) w.data!,
    ];
    String topAfter(String q, String r) {
      final had = chatRanked(q, searchIndex, kPlaces, _january8pm).toSet();
      return chatRanked(
        '$q $r',
        searchIndex,
        kPlaces,
        _january8pm,
      ).firstWhere(had.contains);
    }

    testWidgets('«بحر» then «أرخص»: the cheap lead, then the same sentence', (
      t,
    ) async {
      final first = chatRanked('بحر', searchIndex, kPlaces, _january8pm).first;
      expect(topAfter('بحر', 'أرخص'), first, reason: 'the case being tested');
      await _pump(t);
      await _ask(t, 'بحر');
      final before = replies(t);
      expect(before, hasLength(1));
      await _ask(t, 'أرخص');
      final second = replies(t).where((r) => r != before.single).toList();
      expect(second, ['${ChatCopy.refineSameTopCheap} ${before.single}']);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('«بحر» then «للعيال»: the plain lead — «أرخصها» would be '
        'false', (t) async {
      final first = chatRanked('بحر', searchIndex, kPlaces, _january8pm).first;
      expect(topAfter('بحر', 'للعيال'), first, reason: 'the case being tested');
      await _pump(t);
      await _ask(t, 'بحر');
      await _ask(t, 'للعيال');
      expect(
        find.textContaining(RegExp('^${ChatCopy.refineSameTop} جرّب')),
        findsOneWidget,
      );
      expect(find.textContaining(ChatCopy.refineSameTopCheap), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    // «قهوة» then «للعيال» gives back the same four cafés in the same order:
    // «ضيّقتها لك» said a narrowing had happened that had not (15 October).
    testWidgets('«قهوة» then «للعيال» changes nothing: no lead, the answer '
        'as it is', (t) async {
      final had = chatRanked('قهوة', searchIndex, kPlaces, _january8pm);
      final next = chatRanked(
        'قهوة للعيال',
        searchIndex,
        kPlaces,
        _january8pm,
      ).where(had.toSet().contains).toList();
      expect(next, had, reason: 'the case being tested: nothing changes');
      SalemTranscript.instance.clear();
      await _pump(t);
      await _ask(t, 'قهوة');
      final before = replies(t);
      expect(before, hasLength(1));
      await _ask(t, 'للعيال');
      // Read in the transcript, only what came after the question: on screen
      // the first reply is scrolled away, and a narrowing that drew no reply
      // at all would read the same as one that repeated it.
      final lines = SalemTranscript.instance.lines
          .whereType<ChatText>()
          .toList();
      final asked = lines.lastIndexWhere(
        (l) => l.role == 'user' && l.text == 'للعيال',
      );
      expect(asked, isNonNegative);
      expect(
        [
          for (final l in lines.skip(asked + 1))
            if (l.role == 'agent') l.text,
        ],
        [before.single],
      );
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('«مطعم» then «أرخص» changes the first place: no lead', (
      t,
    ) async {
      final first = chatRanked('مطعم', searchIndex, kPlaces, _january8pm).first;
      final top = topAfter('مطعم', 'أرخص');
      expect(top, isNot(first), reason: 'the case being tested');
      await _pump(t);
      await _ask(t, 'مطعم');
      await _ask(t, 'أرخص');
      expect(
        find.textContaining(RegExp('^جرّب ${getPlace(top)!.nameAr}')),
        findsWidgets,
      );
      expect(find.textContaining('ما تغيّر'), findsNothing);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('what is said to a person is answered, not searched (8 October)', () {
    String said(WidgetTester t) => t
        .widgetList<Text>(find.byType(Text))
        .map((w) => w.data ?? '')
        .where((s) => s.isNotEmpty)
        .join('\n');

    testWidgets('a greeting, a question about him, and two asks', (t) async {
      await _pump(t);
      await _ask(t, 'السلام عليكم');
      expect(
        find.text('${ChatCopy.openerSalam} ${ChatCopy.askTail}'),
        findsOneWidget,
      );
      expect(find.byKey(const ValueKey('chat-places')), findsNothing);
      await _ask(t, 'مين أنت؟');
      expect(find.text(ChatCopy.socialWho), findsOneWidget);
      await _ask(t, 'غيره');
      expect(find.text(ChatCopy.askSubject), findsOneWidget);
      await _ask(t, 'قريب مني');
      expect(find.text(ChatCopy.askArea), findsOneWidget);
      await _ask(t, 'الجهراء');
      expect(find.text(ChatCopy.elsewhere('الجهراء')), findsOneWidget);
      expect(find.byKey(const ValueKey('chat-places')), findsNothing);
      expect(said(t), isNot(contains('ما لقيت')));
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('a greeting in front of a question is answered, then the '
        'question', (t) async {
      await _pump(t);
      await _ask(t, 'السلام عليكم أبي قهوة');
      expect(
        find.textContaining(RegExp('^${ChatCopy.openerSalam} جرّب')),
        findsOneWidget,
      );
      expect(find.byKey(const ValueKey('chat-places')), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('«شكراً» keeps the answer; its chip acts on it even after a '
        'question that found nothing', (t) async {
      await _pump(t);
      await _ask(t, 'قهوة');
      final coffee = chatRanked('قهوة', searchIndex, kPlaces, _january8pm);
      await _ask(t, 'شكراً');
      expect(find.text(ChatCopy.socialThanks), findsOneWidget);
      String whereSlug() => t
          .widget<WainMap>(
            find.descendant(
              of: _newest('chat-where'),
              matching: find.byType(WainMap),
            ),
          )
          .places
          .single
          .slug;
      await t.tap(find.byKey(const ValueKey('chat-chip-وين بالضبط؟')));
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(whereSlug(), coffee.first, reason: 'the first café');
      await _ask(t, 'وين الثاني؟');
      expect(whereSlug(), coffee[1], reason: 'the second café');
      await _ask(t, 'زززققق');
      // The coffee is on screen, so the miss says it stays (14 October).
      expect(find.text(ChatCopy.freeEmptyKept), findsOneWidget);
      // Counted, not only read: the newest map block is the one «وين
      // الثاني؟» drew until a new one comes, so reading it alone passed with
      // the chip asking the (now empty) memory instead of its own answer.
      final before = find.byKey(const ValueKey('chat-where')).evaluate().length;
      await t.tap(find.byKey(const ValueKey('chat-chip-وين بالضبط؟')));
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(
        find.byKey(const ValueKey('chat-where')).evaluate().length,
        before + 1,
        reason: 'the chip after the miss draws a map of its own',
      );
      expect(find.text(ChatCopy.askSubject), findsNothing);
      expect(
        coffee.take(8),
        contains(whereSlug()),
        reason: 'the coffee answer\'s chip, after the miss',
      );
      await t.pumpWidget(const SizedBox());
    });
  });

  // Replayed against the web's free chat on 14 October, each of these was a
  // search: a thanks answered with a house, «كم مكان فيه؟» opened one place,
  // «رقم ٩» under eight a stranger, «مو هذي» the same eight again, and a miss
  // wiped the memory so the «غيره» typed after it asked «عن شنو؟».
  testWidgets('thanks, counts, «no» and a miss keep the answer', (t) async {
    await _pump(t);
    await _ask(t, '👍');
    expect(find.text(ChatCopy.socialOkFresh), findsOneWidget, reason: '👍');
    await _ask(t, 'كم مكان عندك؟');
    expect(
      find.text(ChatCopy.countAll(countAr(kPlaces.length, kPlacesCount))),
      findsOneWidget,
      reason: 'the guide, counted',
    );
    await _ask(t, 'مطعم');
    final ranked = chatRanked('مطعم', searchIndex, kPlaces, _january8pm);
    expect(ranked.length, greaterThan(8), reason: 'more than one page');
    final cards = find.byKey(const ValueKey('chat-places')).evaluate().length;
    await _ask(t, 'يعطيك الصحة');
    expect(find.text(ChatCopy.socialAfia), findsOneWidget);
    await _ask(t, 'كم مكان فيه؟');
    expect(
      find.text(
        ChatCopy.count(
          countAr(ranked.length, kPlacesCount),
          'مطعم',
          toArabicDigits(8),
        ),
      ),
      findsOneWidget,
      reason: 'the answer on screen, counted',
    );
    await _ask(t, 'رقم ٩');
    expect(
      find.text(ChatCopy.beyond('تاسع', countAr(8, kPlacesCount), true)),
      findsOneWidget,
      reason: 'no ninth under eight',
    );
    await _ask(t, 'كم سعره؟');
    final first = getPlace(ranked.first)!;
    expect(
      find.textContaining(
        ChatCopy.priceNote(first.nameAr, kPriceLabel[first.priceLevel]),
      ),
      findsOneWidget,
      reason: 'a band, not a price',
    );
    await _ask(t, 'مو هذي');
    expect(
      find.text(ChatCopy.reject(one: false, more: true)),
      findsOneWidget,
      reason: 'a «no» to the answer',
    );
    expect(
      find.byKey(const ValueKey('chat-places')).evaluate().length,
      cards,
      reason: 'nothing searched for any of it',
    );
    await _ask(t, 'زززققق');
    expect(find.text(ChatCopy.freeEmptyKept), findsOneWidget);
    await _ask(t, 'غيره');
    expect(find.textContaining(ChatCopy.moreIntro), findsOneWidget);
    expect(find.text(ChatCopy.askSubject), findsNothing);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('«الثاني» picks the second card: its card and the share panel', (
    t,
  ) async {
    await _pump(t);
    await _ask(t, 'مطعم');
    final second = getPlace(
      chatRanked('مطعم', searchIndex, kPlaces, _january8pm)[1],
    )!;
    await _ask(t, 'الثاني');
    final picked = _newest('chat-picked');
    expect(
      t
          .widget<PlaceCard>(
            find.descendant(of: picked, matching: find.byType(PlaceCard)),
          )
          .place
          .slug,
      second.slug,
    );
    expect(
      find.descendant(of: picked, matching: find.byType(ShareHangout)),
      findsOneWidget,
    );
    expect(find.textContaining(placeTryLine(second)), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('the pin, the card and the panel point at one place — and '
      '«وين بالضبط؟» answers for it, with a map and the way there', (t) async {
    await _pump(t);
    await _ask(t, 'مطعم');
    final ranked = chatRanked('مطعم', searchIndex, kPlaces, _january8pm);
    final block = _newest('chat-places');
    final third = getPlace(ranked[2])!;
    // A pin.
    _tapPin(t, block, third.slug);
    await t.pump();
    expect(
      _selected(
        t,
        find.descendant(
          of: block,
          matching: find.byKey(ValueKey('place-${third.slug}')),
        ),
      ),
      isTrue,
      reason: 'the share panel follows the pin',
    );
    // The panel, back to the map.
    final fourth = getPlace(ranked[3])!;
    await t.tap(
      find.descendant(
        of: block,
        matching: find.byKey(ValueKey('place-${fourth.slug}')),
      ),
    );
    await t.pump();
    expect(
      t
          .widget<MapPin>(
            find.descendant(
              of: block,
              matching: find.byWidgetPredicate(
                (w) => w is MapPin && w.place.slug == fourth.slug,
              ),
            ),
          )
          .selected,
      isTrue,
      reason: 'the pin follows the panel',
    );
    await _ask(t, 'وين بالضبط؟');
    expect(find.text('${whereLine(fourth)} ${ChatCopy.where}'), findsOneWidget);
    final where = _newest('chat-where');
    expect(
      find.descendant(of: where, matching: find.byType(WainMap)),
      findsOneWidget,
    );
    expect(
      find.descendant(of: where, matching: find.text(ChatCopy.directions)),
      findsOneWidget,
    );
    await t.tap(
      find.descendant(of: where, matching: find.text(ChatCopy.openPlace)),
    );
    await t.pumpAndSettle();
    expect(find.text('place ${fourth.slug}'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('the conversation survives leaving the screen, and still '
      'remembers what it was about', (t) async {
    await _pump(t);
    await _ask(t, 'مطعم');
    final answer = find.byKey(const ValueKey('chat-places'));
    expect(answer, findsOneWidget);
    // Gone: the screen is disposed, as a tab switch or a pop disposes it.
    await t.pumpWidget(const SizedBox());
    await _pump(t);
    expect(find.text('مطعم'), findsWidgets, reason: 'his question, restored');
    expect(answer, findsOneWidget, reason: 'and its answer');
    await _ask(t, 'غيره');
    expect(
      _railSlugs(t, _newest('chat-places')),
      chatRanked(
        'مطعم',
        searchIndex,
        kPlaces,
        _january8pm,
      ).skip(8).take(8).toList(),
      reason: '«غيره» reads the restored memory',
    );
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('a handed-over question is asked once, as his own message', (
    t,
  ) async {
    await _pump(t, q: 'بحر');
    final user = find.byWidgetPredicate((w) => w is Text && w.data == 'بحر');
    expect(user, findsOneWidget);
    expect(find.byKey(const ValueKey('chat-places')), findsOneWidget);
    await t.pump(const Duration(seconds: 1));
    await t.tap(find.byKey(const ValueKey('chat-chip-غيره')));
    await t.pump(const Duration(milliseconds: 400));
    // Counted in the transcript: the bubble itself may be scrolled away.
    expect(
      SalemTranscript.instance.lines.whereType<ChatText>().where(
        (l) => l.role == 'user' && l.text == 'بحر',
      ),
      hasLength(1),
      reason: 'not asked a second time',
    );
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('«اقرا لي الردود»: off until pressed, remembered, and his '
      'replies are read in his voice', (t) async {
    await _pump(t);
    await _ask(t, 'مطعم');
    expect(_voice.said, isEmpty, reason: 'off by default');
    await t.tap(find.byKey(const ValueKey('chat-read-aloud')));
    await t.pump();
    expect(_state.salemReadAloud, isTrue);
    await _ask(t, 'الثاني');
    expect(_voice.said, hasLength(1));
    expect(_voice.said.single.$2, PersonaId.salem);
    await t.tap(find.byKey(const ValueKey('chat-read-aloud')));
    await t.pump();
    expect(_state.salemReadAloud, isFalse);
    expect(_voice.stops, greaterThan(0), reason: 'turning it off stops him');
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('«كلّم سالم» places his call from his header, with no detour '
      'to /find; «شوف الكل بالبحث» opens the same question as a search', (
    t,
  ) async {
    await _pump(t);
    expect(_call.active, isFalse);
    // Green, as /find's call button is: a red handset reads as «hang up».
    final button = t.widget<FilledButton>(
      find.byKey(const ValueKey('chat-call-salem')),
    );
    expect(
      button.style?.backgroundColor?.resolve(<WidgetState>{}),
      WainColors.palm600,
    );
    await t.tap(find.byKey(const ValueKey('chat-call-salem')));
    await t.pump();
    expect(_call.active, isTrue, reason: 'one tap places the call');
    expect(
      _call.persona,
      CallPersona.salem,
      reason: 'his header places his call, never hers',
    );
    expect(find.text('the find screen'), findsNothing);
    // While his call is up the button says so: coral, and «expanded» for a
    // screen reader — it stayed green and silent until 14 October.
    final live = t.widget<FilledButton>(
      find.byKey(const ValueKey('chat-call-salem')),
    );
    expect(
      live.style?.backgroundColor?.resolve(<WidgetState>{}),
      WainColors.coral600,
      reason: 'coral while his call is up',
    );
    expect(
      t
          .getSemantics(find.byKey(const ValueKey('chat-call-salem')))
          .flagsCollection
          .isExpanded,
      Tristate.isTrue,
    );
    _call.hangUp();
    await t.pump();
    expect(
      t
          .widget<FilledButton>(find.byKey(const ValueKey('chat-call-salem')))
          .style
          ?.backgroundColor
          ?.resolve(<WidgetState>{}),
      WainColors.palm600,
      reason: 'green again once the call is over',
    );
    await t.pumpWidget(const SizedBox());
    await _pump(t);
    await _ask(t, 'مطعم');
    await t.tap(find.byKey(const ValueKey('chat-see-all')).first);
    await t.pumpAndSettle();
    expect(find.text('search for مطعم'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  group('a question handed over from شوق (7 October)', () {
    final want = chatRanked('رخيص', searchIndex, kPlaces, _january8pm)[0];

    testWidgets('the test can tell the two readings apart', (t) async {
      // «رخيص» narrows a remembered answer, so read against an older chat
      // about coffee it became «قهوة رخيص» — which leads with another place.
      expect(
        chatRanked('قهوة رخيص', searchIndex, kPlaces, _january8pm)[0],
        isNot(want),
      );
    });

    testWidgets('is asked fresh after an older chat, and says where it came '
        'from', (t) async {
      SalemTranscript.instance.clear();
      await _pump(t);
      await _ask(t, 'قهوة');
      await t.pumpWidget(const SizedBox());
      await _pump(t, q: 'رخيص', from: 'shouq');
      expect(find.text('من جواب شوق: «رخيص»'), findsOneWidget);
      expect(_railSlugs(t, _newest('chat-places')).first, want);
      // The list is lazy, so the older bubble is read from the transcript.
      expect(
        SalemTranscript.instance.lines.whereType<ChatText>().where(
          (l) => l.role == 'user' && l.text == 'قهوة',
        ),
        hasLength(1),
        reason: 'the older chat stays',
      );
      await t.pumpWidget(const SizedBox());
      SalemTranscript.instance.clear();
    });

    testWidgets('from her call says so', (t) async {
      SalemTranscript.instance.clear();
      await _pump(t, q: 'رخيص', from: 'call');
      expect(find.text('من مكالمتك مع شوق: «رخيص»'), findsOneWidget);
      expect(_railSlugs(t, _newest('chat-places')).first, want);
      await t.pumpWidget(const SizedBox());
      SalemTranscript.instance.clear();
    });

    testWidgets('a question with no source draws no line', (t) async {
      SalemTranscript.instance.clear();
      await _pump(t, q: 'رخيص');
      expect(find.textContaining('من جواب شوق'), findsNothing);
      expect(find.textContaining('من مكالمتك'), findsNothing);
      await t.pumpWidget(const SizedBox());
      SalemTranscript.instance.clear();
    });
  });

  for (final size in const [Size(390, 844), Size(320, 568), Size(800, 1280)]) {
    testWidgets('${size.width.toInt()}: an answer, a pick and a «where» lay '
        'out without overflow, and a tall answer is shown from its sentence', (
      t,
    ) async {
      await _pump(t, size: size);
      await _ask(t, 'مطعم');
      await t.pumpAndSettle();
      // The sentence that starts the reply is on screen, not above it.
      final sentence = find.textContaining(
        placeTryLine(
          getPlace(chatRanked('مطعم', searchIndex, kPlaces, _january8pm)[0])!,
        ),
      );
      expect(sentence, findsOneWidget);
      final list = t.getRect(find.byType(ListView).first);
      expect(
        t.getRect(sentence).top,
        greaterThanOrEqualTo(list.top),
        reason: 'the reply starts on screen',
      );
      await _ask(t, 'الثاني');
      await t.pumpAndSettle();
      await _ask(t, 'وين بالضبط؟');
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
      // The header holds its two controls at every width.
      expect(find.byKey(const ValueKey('chat-read-aloud')), findsOneWidget);
      expect(find.byKey(const ValueKey('chat-call-salem')), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });
  }

  // app-salem#1 (14 October): the transcript is a reversed list with no keys
  // for its rows, so every appended line rebuilt the answer's block — and its
  // pick, its panel and its time went with it. The block now keeps its pick on
  // the line, and its rows are found by their lines.
  group('a place picked in an answer keeps its pick', () {
    testWidgets('the pin and the panel still point at the pick after the next '
        'message', (t) async {
      await _pump(t);
      await _ask(t, 'مطعم');
      final ranked = chatRanked('مطعم', searchIndex, kPlaces, _january8pm);
      final third = getPlace(ranked[2])!;
      await _pick(t, third.slug);
      await _ask(t, 'شكراً');
      _expectPicked(t, third.slug);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('…and still after a dozen messages, when the answer has '
        'scrolled out of the list and back', (t) async {
      await _pump(t);
      await _ask(t, 'مطعم');
      final ranked = chatRanked('مطعم', searchIndex, kPlaces, _january8pm);
      final third = getPlace(ranked[2])!;
      await _pick(t, third.slug);
      for (var i = 0; i < 12; i++) {
        await _ask(t, 'شكراً');
      }
      await t.dragUntilVisible(
        find.byKey(const ValueKey('chat-places')),
        find.byType(ListView).first,
        const Offset(0, 300),
        maxIteration: 200,
      );
      await t.pump();
      _expectPicked(t, third.slug);
      await t.pumpWidget(const SizedBox());
    });
  });

  // 14 November review (test-strength): the properties in the test below pass
  // whatever «رجوع»'s closure does, so a no-op onTap was green. This one performs
  // the semantic tap and checks where it went: on this host the fallback is /find.
  testWidgets('a screen reader\'s double tap on «رجوع» goes back', (t) async {
    final handle = t.ensureSemantics();
    await _pump(t);
    t.semantics.tap(find.semantics.byLabel('رجوع'));
    // Not pumpAndSettle: the chat's dots and the sun never settle.
    await t.pump(const Duration(milliseconds: 500));
    await t.pump(const Duration(milliseconds: 500));
    expect(
      find.text('the find screen'),
      findsOneWidget,
      reason: 'the double tap goes back, to the fallback',
    );
    handle.dispose();
  });

  // 14 November review, A3: the back button and the map's move toggle excluded
  // their own tap, so a screen reader's double tap reached a button with no
  // action. The same rule as the two above.
  testWidgets('«رجوع» and «حرّك الخريطة» act for a screen reader too', (
    t,
  ) async {
    final handle = t.ensureSemantics();
    await _pump(t);
    expect(
      t.getSemantics(find.byKey(const ValueKey('back-fab'))),
      matchesSemantics(isButton: true, hasTapAction: true, label: 'رجوع'),
    );
    await _ask(t, 'مطعم');
    await t.pump();
    t.semantics.tap(find.semantics.byLabel('حرّك الخريطة'));
    await t.pump();
    expect(
      find.text('ثبّت الخريطة'),
      findsOneWidget,
      reason: 'the double tap moves the map',
    );
    handle.dispose();
  });

  // app-salem#2 (14 October): a screen reader's double tap on «اقرا لي الردود»
  // and «كلّم سالم» reached nodes with no tap action — the wrapper excluded
  // the button's own semantics and gave it none.
  testWidgets('«اقرا لي الردود» and «كلّم سالم» act for a screen reader too', (
    t,
  ) async {
    final handle = t.ensureSemantics();
    await _pump(t);
    expect(
      t.getSemantics(find.byKey(const ValueKey('chat-read-aloud'))),
      matchesSemantics(
        isButton: true,
        hasTapAction: true,
        hasToggledState: true,
        isToggled: false,
        label: ChatCopy.readAloud,
      ),
    );
    t.semantics.tap(find.semantics.byLabel(ChatCopy.readAloud));
    await t.pump();
    expect(_state.salemReadAloud, isTrue, reason: 'the double tap turns it on');
    expect(
      t.getSemantics(find.byKey(const ValueKey('chat-call-salem'))),
      matchesSemantics(
        isButton: true,
        hasTapAction: true,
        hasExpandedState: true,
        isExpanded: false,
        label: ChatCopy.callSalem,
      ),
    );
    t.semantics.tap(find.semantics.byLabel(ChatCopy.callSalem));
    await t.pump();
    expect(_call.active, isTrue, reason: 'the double tap places his call');
    expect(_call.persona, CallPersona.salem);
    _call.hangUp();
    await t.pump();
    await t.pumpWidget(const SizedBox());
    handle.dispose();
  });

  // app-salem#3 (14 October): the web's transcript is a polite live region, so
  // a screen reader hears each of his replies once. The app's had none; its
  // only live region was the header's status, which does not change with a
  // reply. The newest reply is marked, and only the newest.
  testWidgets('his replies are a polite live region, the newest reply only, '
      'and his name is a heading', (t) async {
    final handle = t.ensureSemantics();
    await _pump(t);
    // The reply's own bubble: the hangout panel has live regions of its own,
    // so the test reads the bubble's text and asks whether a region holds it.
    final thanks = find.text(ChatCopy.socialThanks);
    await _ask(t, 'شكراً');
    expect(
      find.ancestor(of: thanks, matching: _liveRegion),
      findsOneWidget,
      reason: 'the newest reply is announced',
    );
    await _ask(t, 'مطعم');
    final ranked = chatRanked('مطعم', searchIndex, kPlaces, _january8pm);
    final answer = find.textContaining(placeTryLine(getPlace(ranked[0])!));
    expect(
      find.ancestor(of: answer, matching: _liveRegion),
      findsOneWidget,
      reason: 'one region at a time: the newest reply',
    );
    expect(
      find.ancestor(of: thanks, matching: _liveRegion),
      findsNothing,
      reason: 'the older reply is no longer the news',
    );
    expect(
      find.ancestor(
        of: find.text(kSalemName),
        matching: find.byWidgetPredicate(
          (w) => w is Semantics && w.properties.header == true,
        ),
      ),
      findsOneWidget,
      reason: 'his name is the heading of the chat',
    );
    // Coming back to the kept chat announces nothing: it is not news.
    await t.pumpWidget(const SizedBox());
    await _pump(t);
    expect(thanks, findsOneWidget, reason: 'the kept chat is back');
    expect(
      find.ancestor(of: thanks, matching: _liveRegion),
      findsNothing,
      reason: 'a restored line is not announced again',
    );
    expect(
      find.ancestor(of: answer, matching: _liveRegion),
      findsNothing,
      reason: 'a restored answer is not announced again',
    );
    await t.pumpWidget(const SizedBox());
    handle.dispose();
  });

  // app-salem#4 (14 October): «اكتب لسالم» from a call placed in his chat
  // pushed a second /salem over the first, and each chat saved its own copy
  // of the lines over the other's.
  testWidgets('«اكتب لسالم» from a call placed in his chat stays in that one '
      'chat', (t) async {
    t.view.physicalSize = const Size(390 * 2, 844 * 2);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);
    final sessions = <FakeSession>[];
    await t.pumpWidget(
      WainApp(
        state: AppState.ephemeral(),
        initialLocation: '/salem',
        sessionFactory: ({required bool local}) {
          final s = FakeSession()..local = local;
          sessions.add(s);
          return s;
        },
        checkMic: () async => MicResult.ok,
        keepAlive: FakeKeepAlive(),
      ),
    );
    await t.pump(const Duration(milliseconds: 300));
    final call = read<CallController>(t, find.byType(SalemScreen));
    await call.start(persona: CallPersona.salem);
    await t.pump();
    // A phone that cannot listen: the sheet offers «اكتب لسالم».
    sessions.single.onError!('refused');
    await t.pump();
    call.typeToSalem();
    await t.pump();
    await t.pump(const Duration(milliseconds: 300));
    final router = GoRouter.of(t.element(find.byType(SalemScreen).first));
    expect(
      router.routerDelegate.currentConfiguration.matches.where(
        (m) => m.matchedLocation == '/salem',
      ),
      hasLength(1),
      reason: 'his chat is on screen once',
    );
    await t.pumpWidget(const SizedBox());
  });

  // app-salem#5 (14 October): the send button was outside the box, so a tap on
  // it dismissed the keyboard, and the keyboard's own send key did the same.
  // The site keeps it up («Enter kept it up», 15 October).
  testWidgets('the keyboard stays up after a message, tapped or sent with the '
      'key', (t) async {
    await _pump(t);
    await t.enterText(find.byKey(const ValueKey('chat-input')), 'قهوة');
    await t.pump();
    await t.tap(find.byKey(const ValueKey('chat-send')));
    await t.pump();
    expect(_inputFocus(t).hasFocus, isTrue, reason: 'a tapped send');
    await t.pump(kFreeBeat);
    expect(t.testTextInput.isVisible, isTrue);
    await t.enterText(find.byKey(const ValueKey('chat-input')), 'بحر');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await t.pump();
    expect(_inputFocus(t).hasFocus, isTrue, reason: 'the key sends too');
    expect(t.testTextInput.isVisible, isTrue);
    await t.pumpWidget(const SizedBox());
  });
}

/// The panel's choice for [slug], tapped as a finger does.
Future<void> _pick(WidgetTester t, String slug) async {
  await t.tap(
    find.descendant(
      of: _newest('chat-places'),
      matching: find.byKey(ValueKey('place-$slug')),
    ),
  );
  await t.pump();
}

/// The newest answer still points at [slug]: its pin is selected, and the
/// share panel is for it.
void _expectPicked(WidgetTester t, String slug) {
  final block = _newest('chat-places');
  final pin = t.widget<MapPin>(
    find.descendant(
      of: block,
      matching: find.byWidgetPredicate(
        (w) => w is MapPin && w.place.slug == slug,
      ),
    ),
  );
  expect(pin.selected, isTrue, reason: 'the pin is selected');
  final share = t.widget<ShareHangout>(
    find.descendant(of: block, matching: find.byType(ShareHangout)),
  );
  expect(share.place.slug, slug, reason: 'the share panel is for it');
}

/// A live region the transcript marks (a reply's own line).
final _liveRegion = find.byWidgetPredicate(
  (w) => w is Semantics && w.properties.liveRegion == true,
);

FocusNode _inputFocus(WidgetTester t) => t
    .widget<EditableText>(
      find.descendant(
        of: find.byKey(const ValueKey('chat-input')),
        matching: find.byType(EditableText),
      ),
    )
    .focusNode;
