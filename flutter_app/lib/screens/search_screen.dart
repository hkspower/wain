import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../ai/agent_job.dart';
import '../ai/call_controller.dart';
import '../ai/config.dart';
import '../app/app_state.dart';
import '../data/answer_order.dart';
import '../data/catalogue.dart';
import '../data/categories.g.dart';
import '../data/models.dart';
import '../data/places.g.dart';
import '../data/search.dart';
import '../data/social_act.dart';
import '../data/text_kit.dart';
import '../data/voice_lines.dart';
import '../app/shell.dart' show openTab;
import '../map/wain_map.dart';
import '../share/hangout.dart' show kChoiceMax;
import '../share/hangout_panel.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../voice/voice_service.dart';
import '../widgets/art.dart';
import '../widgets/category_chip.dart';
import '../widgets/closed_pill.dart';
import '../widgets/layout.dart';
import '../widgets/marked.dart';
import '../widgets/place_card.dart';
import '../widgets/svg.dart';

const _kinds = [
  ('all', 'الكل'),
  ('place', 'أماكن'),
  ('category', 'تصنيفات'),
  ('area', 'مناطق'),
  ('page', 'صفحات'),
];
const _suggestions = [
  'قهوة هادية',
  'طلعة مع العيال',
  'بحر',
  'أكل كويتي',
  'متحف',
  'السالمية',
];

/// Handed to /search (`extra`) by the home's box: someone who tapped a search
/// box is about to type. Any other way in — a call she answers here, a link —
/// keeps the keyboard down.
const kFocusSearch = 'type';

/// Search: one box, three ways in — type, call شوق, or look at the map.
/// The ranked engine is the web's own (ported, and proved by replaying its
/// answers); results, map and the hangout panel all point at the same place.
class SearchScreen extends StatefulWidget {
  final String initialQuery;

  /// Open with the box ready to type in ([kFocusSearch]).
  final bool focus;
  const SearchScreen({super.key, this.initialQuery = '', this.focus = false});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.initialQuery,
  );
  String _kind = 'all';
  String? _activeSlug;

  /// The map is a bar under the count until it is asked for — the site's
  /// layout since 7 October. A search costs no tiles until then, and the first
  /// result row is not pushed a screen down by a map nobody opened.
  bool _mapOpen = false;
  Timer? _speakTimer;

  /// The share panel, for «رسّلها للربع» in her answer to bring into view.
  final _shareKey = GlobalKey();

  /// «رسّلها للربع» for the place she named: the page's own share panel, on
  /// it — the web's ShouqAnswer `onShare` (3 October).
  void _shareFromAnswer(String slug) {
    HapticFeedback.selectionClick();
    setState(() => _activeSlug = slug);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _shareKey.currentContext;
      if (!mounted || ctx == null) return;
      Scrollable.ensureVisible(
        ctx,
        duration: MediaQuery.of(context).disableAnimations
            ? Duration.zero
            : const Duration(milliseconds: 300),
        curve: Curves.easeOut,
      );
    });
  }

  String _lastSpoken = '';

  /// The question the keyboard's search key was pressed on.
  String? _entered;

  String get _q => _controller.text;

  @override
  void didUpdateWidget(SearchScreen old) {
    super.didUpdateWidget(old);
    // A same-route push (?q=…) doesn't remount: adopt it.
    if (widget.initialQuery != old.initialQuery &&
        widget.initialQuery.isNotEmpty &&
        widget.initialQuery != _q) {
      _controller.text = widget.initialQuery;
      _activeSlug = null;
    }
  }

  @override
  void dispose() {
    _speakTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  List<SearchHit> _hits(String q, {String? kind, int limit = 40}) => search(
    q,
    searchIndex,
    limit: limit,
    kinds: (kind == null || kind == 'all') ? null : [kind],
  );

  /// The last answer, by query and kind. `build()` runs on every highlight of
  /// a pin or a row, not only on a new query, and each run searched the whole
  /// index twice (the list and the per-kind counts). Same question, same
  /// answer: it is asked once now.
  (String, String)? _memoKey;
  List<SearchHit> _memoHits = const [];
  List<SearchHit> _memoAll = const [];
  AnswerClock _memoClock = kuwaitClock();
  // What `answerOrder` read beside the order (8 October): a greeting or a
  // «who are you», «قريب مني», a part of Kuwait with nothing in it, a word
  // the place named did not answer.
  Special? _memoSpecial;
  SocialAct? _memoOpener;
  List<String>? _memoMissed;
  @visibleForTesting
  int searchRuns = 0;

  /// The hits in the order her answer gives them (`answerOrder` — the order
  /// the chat uses too), with Kuwait's month and hour read with them. A
  /// question with no topic comes back as the hour's default picks, and the
  /// per-kind counts are of those, not of the search's matches for «وين».
  (List<SearchHit>, List<SearchHit>) _results(String q) {
    final key = (q, _kind);
    if (key != _memoKey) {
      searchRuns++;
      _memoKey = key;
      _memoClock = kuwaitClock();
      if (q.isEmpty) {
        _memoHits = const [];
        _memoAll = const [];
      } else {
        // The engine is given the question as `readQuestion` reads it: a
        // greeting in front taken off, a message that is all greeting not
        // searched at all (the web's SearchClient, 8 October).
        final read = readQuestion(q);
        final ordered = answerOrder(
          q,
          read.social != null ? const [] : _hits(read.query, kind: _kind),
          searchIndex,
          kPlaces,
          _memoClock,
        );
        _memoSpecial = ordered.special;
        _memoOpener = ordered.opener;
        _memoMissed = ordered.missed;
        _memoHits = ordered.fallback && _kind != 'all' && _kind != 'place'
            ? const []
            : ordered.hits;
        _memoAll = ordered.fallback
            ? answerOrder(q, const [], searchIndex, kPlaces, _memoClock).hits
            : _hits(read.query, limit: 200);
      }
    }
    return (_memoHits, _memoAll);
  }

  List<Place> _placesOf(List<SearchHit> hits) {
    final bySlug = {for (final p in kPlaces) p.slug: p};
    final out = <Place>[];
    for (final h in hits) {
      if (h.doc.kind != 'place') continue;
      final p = bySlug[h.doc.id.substring(6)];
      if (p != null) out.add(p);
    }
    return out;
  }

  /// Speak the answer once the query settles, but only if it changed what
  /// would be said, and never while the voice is off.
  void _maybeSpeak(List<SearchHit> hits, List<Place> hitPlaces) {
    final state = context.read<AppState>();
    if (!state.voiceEnabled) return;
    _speakTimer?.cancel();
    final q = _q.trim();
    if (q.isEmpty) {
      _lastSpoken = '';
      return;
    }
    // A typed question is waited on, because the next word may be on its way.
    // One that was spoken, or sent with the keyboard's search key, is finished
    // when it arrives (the web's SearchClient, 22 December).
    final done = q == _entered || q == widget.initialQuery.trim();
    _speakTimer = Timer(Duration(milliseconds: done ? 30 : 700), () {
      if (!mounted) return;
      final answer = _answer(q, hits, hitPlaces);
      // By the words, not by the result list: a hello and a thank-you both come
      // back with no results, so the second was taken for the first said again.
      final sig = answer.where((p) => !p.optional).map((p) => p.text).join(' ');
      if (sig == _lastSpoken) return;
      _lastSpoken = sig;
      // Not into a call's open microphone: her show_places opens this screen
      // mid-call, and the device voice read the answer over her, where the
      // agent could take it for the caller cutting in (2 December; the web's
      // callListening() at fire time). Counted as said, so it is not read out
      // once the call ends either — she has already said it.
      if (context.read<CallController?>()?.listening ?? false) return;
      context.read<VoiceService>().speak(answer);
    });
  }

  List<SpeechPart> _answer(
    String q,
    List<SearchHit> hits,
    List<Place> hitPlaces,
  ) => answerParts(
    hits.map((h) => h.doc.title).toList(),
    hitPlaces,
    asked: null,
    // Kuwait's, read with the hits — it was the device's month, and no hour.
    month: _memoClock.month,
    hour: _memoClock.hour,
    special: _memoSpecial,
    opener: _memoOpener,
    missed: _memoMissed,
    firstIsPage: hits.isNotEmpty && hits.first.doc.kind == 'page',
  );

  /// What the card shows: the lead line with the notes around it — a
  /// greeting said back, «ما عندي «ياباني» بالضبط», the question back. The
  /// best time and the heat line are for the voice, as before; «أقترح
  /// عليك:» only in front of a place (the web's ShouqAnswer).
  static String? cardText(List<SpeechPart> parts) {
    bool isTry(SpeechPart p) => p.key?.startsWith('try-') ?? false;
    bool isWarning(SpeechPart p) => p.key?.startsWith('summer-') ?? false;
    var lead = parts.indexWhere(isTry);
    if (lead < 0) {
      lead = parts.indexWhere((p) => !p.optional && !p.note && !isWarning(p));
    }
    final shown = <String>[];
    for (var i = 0; i < parts.length; i++) {
      final p = parts[i];
      if (i == lead) {
        shown.add(isTry(p) ? 'أقترح عليك: ${p.text}' : p.text);
      } else if (p.note) {
        shown.add(p.text);
      }
    }
    return shown.isEmpty ? null : shown.join(' ');
  }

  @override
  Widget build(BuildContext context) {
    final q = _q.trim();
    final (hits, all) = _results(q);
    final counts = {
      'all': all.length,
      for (final k in ['place', 'category', 'area', 'page'])
        k: all.where((h) => h.doc.kind == k).length,
    };
    final hitPlaces = _placesOf(hits);
    // Her answer, once, for the card and for the voice.
    final parts = q.isEmpty
        ? const <SpeechPart>[]
        : _answer(q, hits, hitPlaces);
    final recommends = parts.any((p) => p.key?.startsWith('try-') ?? false);
    // The active place must still be in the results, or the panel would point
    // at something the list no longer shows.
    final active = hitPlaces.any((p) => p.slug == _activeSlug)
        ? _activeSlug
        : (hitPlaces.isEmpty ? null : hitPlaces.first.slug);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _maybeSpeak(hits, hitPlaces);
    });

    return ListView(
      padding: EdgeInsets.zero,
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      children: [
        PageColumn(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        'دوّر بدليل وين',
                        style: wainText(
                          WainText.s4xl,
                          weight: FontWeight.w700,
                          color: WainColors.ink900,
                        ),
                      ),
                    ),
                  ),
                  const _VoiceControls(),
                ],
              ),
              // No «١. دوّر بالكتابة · ٢. كلّمي شوق · ٣. عالخريطة» line: only the
              // middle item was a link, so it read like a stepper; the call link
              // moved to the empty state (3 October).
              // The gap grows with the words: at twice the size the dots under
              // «في» were behind the box.
              SizedBox(height: MediaQuery.textScalerOf(context).scale(10)),
              _QueryBox(
                controller: _controller,
                autofocus: widget.focus,
                onChanged: () {
                  // A question typed over the call's is typed, not «من
                  // مكالمتك»: the web's /search forgets `asked` on the first
                  // edit (14 October). Nothing to do without a controller.
                  context.read<CallController?>()?.forgetLastQueryUnless(_q);
                  // And it is the job: answered on this device, it replaces
                  // the one an earlier agent left, which the next agent was
                  // told as the visitor's latest question (2 December).
                  noteTypedQuestion(_q);
                  setState(() {});
                },
                onEntered: () => setState(() => _entered = _q.trim()),
                onClear: () => setState(() => _controller.clear()),
              ),
              // Only the kinds this query found: a greyed chip that cannot be
              // tapped was an answer drawn as a control (3 October).
              if (q.isNotEmpty && counts['all']! > 0) ...[
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final (id, label) in _kinds)
                      if (counts[id]! > 0)
                        WainChip(
                          key: ValueKey('kind-$id'),
                          label: '$label ${toArabicDigits(counts[id]!)}',
                          active: _kind == id,
                          onTap: () => setState(() => _kind = id),
                        ),
                  ],
                ),
              ],
              const SizedBox(height: 20),
              if (q.isEmpty) ...[
                _Suggestions(
                  onPick: (s) {
                    // A suggestion is a question typed here (the web's
                    // review of 14 November, search 511).
                    noteTypedQuestion(s);
                    setState(() => _controller.text = s);
                  },
                ),
                const SizedBox(height: 20),
                const _EmptyWaysOn(),
              ] else ...[
                // Above the branch, as on the web: she answers a greeting, a
                // «قريب مني» and a part of Kuwait with nothing in it too, and
                // those have no list under them.
                if (cardText(parts) case final text?)
                  _AnswerLine(
                    text: text,
                    query: q,
                    // «رسّلها للربع» only for a place she named: a greeting
                    // answered over the hour's picks recommends none of them.
                    onShare: recommends
                        ? () => _shareFromAnswer(hitPlaces.first.slug)
                        : null,
                    // The job goes with the question: the places she put on
                    // screen, in their order, and the one pointed at — so
                    // «الثاني» in his chat is her second, and his agent is
                    // told what she found (agent_job.dart). Her call's after
                    // her agent call too, where the web counts her free call
                    // only (its `asked` is the free call's) and files this as
                    // her written answer's: the controller knows the call
                    // asked it either way, so the app keeps the truer label.
                    onToSalem: (fromCall) {
                      final slugs = [for (final p in hitPlaces) p.slug];
                      final picked = _activeSlug;
                      writeJob(
                        fromCall ? JobAgent.shouqCall : JobAgent.shouqAnswer,
                        asked: q,
                        shown: slugs.take(8).toList(),
                        ranked: slugs,
                        picked: picked != null && slugs.contains(picked)
                            ? picked
                            : null,
                      );
                    },
                  ),
                if (hits.isNotEmpty) ...[
                  Text(
                    countAr(hits.length, kResultsCount),
                    style: wainText(WainText.sm, color: WainColors.ink500),
                  ),
                  const SizedBox(height: 12),
                  if (hitPlaces.isNotEmpty && !_mapOpen)
                    _MapBar(
                      count: hitPlaces.length,
                      onOpen: () => setState(() => _mapOpen = true),
                    ),
                  if (hitPlaces.isNotEmpty && _mapOpen) ...[
                    _MapHeader(
                      count: hitPlaces.length,
                      onHide: () => setState(() => _mapOpen = false),
                    ),
                    const SizedBox(height: 8),
                    LayoutBuilder(
                      // As tall as it is wide, up to half the screen: 260px was
                      // a letterbox for a country whose places run wide and
                      // shallow. The site's opened map is ~370 at 390 for the
                      // same reason.
                      builder: (context, box) {
                        final screen = MediaQuery.sizeOf(context).height;
                        final h = box.maxWidth
                            .clamp(0.0, screen * 0.5)
                            .clamp(300.0, 520.0)
                            .toDouble();
                        return WainMap(
                          key: const ValueKey('search-map'),
                          places: hitPlaces,
                          activeSlug: active,
                          onActive: (s) => setState(() => _activeSlug = s),
                          onOpen: (p) => context.push('/places/${p.slug}'),
                          height: h,
                        );
                      },
                    ),
                  ],
                  const SizedBox(height: 12),
                  for (var i = 0; i < hits.length; i++)
                    _ResultRow(
                      hit: hits[i],
                      active: hits[i].doc.id == 'place:$active',
                      onHover: (slug) => setState(() => _activeSlug = slug),
                    ),
                  if (hitPlaces.isNotEmpty && active != null)
                    KeyedSubtree(
                      key: _shareKey,
                      child: ShareHangout(
                        key: const ValueKey('search-hangout'),
                        place: hitPlaces.firstWhere((p) => p.slug == active),
                        choices: hitPlaces.take(kChoiceMax).toList(),
                        onChoose: (s) => setState(() => _activeSlug = s),
                      ),
                    ),
                ] else if (_memoSpecial is! SocialSpecial)
                  // «شكراً», «مع السلامة»: nothing was asked, so there is no
                  // dead end to announce — her word back is the whole of it.
                  const _DeadEnd(),
              ],
              const SizedBox(height: 24),
            ],
          ),
        ),
      ],
    );
  }
}

/// «٤ على الخريطة · اعرض الخريطة»: the map, folded. One tap opens it in place.
class _MapBar extends StatelessWidget {
  final int count;
  final VoidCallback onOpen;
  const _MapBar({required this.count, required this.onOpen});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      child: Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(WainRadius.s2xl),
          side: const BorderSide(color: WainColors.lineControl),
        ),
        child: InkWell(
          key: const ValueKey('search-map-bar'),
          borderRadius: BorderRadius.circular(WainRadius.s2xl),
          onTap: () {
            HapticFeedback.selectionClick();
            onOpen();
          },
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Row(
                children: [
                  WainSvg.icon('map', size: 18, color: WainColors.ink900),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      '${toArabicDigits(count)} على الخريطة',
                      style: wainText(
                        WainText.sm,
                        weight: FontWeight.w600,
                        color: WainColors.ink900,
                      ),
                    ),
                  ),
                  Text(
                    'اعرض الخريطة',
                    style: wainText(
                      WainText.xs,
                      weight: FontWeight.w600,
                      color: WainColors.ink700,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The opened map's own line: the count, and the way back to the bar.
class _MapHeader extends StatelessWidget {
  final int count;
  final VoidCallback onHide;
  const _MapHeader({required this.count, required this.onHide});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        WainSvg.icon('map', size: 18, color: WainColors.ink900),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            '${toArabicDigits(count)} على الخريطة',
            style: wainText(
              WainText.sm,
              weight: FontWeight.w600,
              color: WainColors.ink700,
            ),
          ),
        ),
        OutlinedButton(
          key: const ValueKey('search-map-hide'),
          onPressed: onHide,
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, 48),
            backgroundColor: Colors.white,
            foregroundColor: WainColors.ink900,
            side: const BorderSide(color: WainColors.lineControl),
            shape: const StadiumBorder(),
          ),
          child: const Text('سكّرها'),
        ),
      ],
    );
  }
}

class _QueryBox extends StatelessWidget {
  final TextEditingController controller;
  final bool autofocus;
  final VoidCallback onChanged;

  /// The keyboard's search key: the question is finished.
  final VoidCallback onEntered;
  final VoidCallback onClear;
  const _QueryBox({
    required this.controller,
    required this.autofocus,
    required this.onChanged,
    required this.onEntered,
    required this.onClear,
  });

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: AlignmentDirectional.centerEnd,
      children: [
        TextField(
          onTapOutside: (_) => FocusManager.instance.primaryFocus?.unfocus(),
          key: const ValueKey('search-input'),
          controller: controller,
          autofocus: autofocus,
          onChanged: (_) => onChanged(),
          onSubmitted: (_) => onEntered(),
          textInputAction: TextInputAction.search,
          style: wainText(WainText.lg, color: WainColors.ink800),
          decoration: InputDecoration(
            hintText: 'دوّر على مكان أو جو…',
            contentPadding: const EdgeInsetsDirectional.fromSTEB(
              56,
              16,
              56,
              16,
            ),
            prefixIcon: Padding(
              padding: const EdgeInsets.all(14),
              child: WainSvg.icon('search', size: 20, color: WainColors.ink500),
            ),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(WainRadius.s2xl),
              borderSide: const BorderSide(color: WainColors.lineControl),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(WainRadius.s2xl),
              borderSide: const BorderSide(color: WainColors.lineControl),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsetsDirectional.only(end: 10),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (controller.text.isNotEmpty)
                IconButton(
                  tooltip: 'مسح البحث',
                  onPressed: onClear,
                  icon: WainSvg.icon(
                    'close',
                    size: 16,
                    color: WainColors.ink500,
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _VoiceControls extends StatelessWidget {
  const _VoiceControls();

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final voice = context.read<VoiceService>();
    final on = state.voiceEnabled;
    void turn() {
      state.setVoiceEnabled(!on);
      if (!on) {
        voice.speak(helloParts(state.persona));
      } else {
        voice.stop();
      }
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        // The IconButton draws its own unnamed semantics node, which the
        // label here did not reach (labeledTapTargetGuideline found it), so
        // this node stands for it, tap and all.
        Semantics(
          container: true,
          button: true,
          toggled: on,
          label: on ? 'إيقاف الصوت' : 'تشغيل الصوت',
          excludeSemantics: true,
          onTap: turn,
          child: IconButton(
            key: const ValueKey('voice-toggle'),
            onPressed: turn,
            icon: WainSvg.icon(
              on ? 'speaker' : 'speakeroff',
              size: 22,
              color: on ? WainColors.ink900 : WainColors.ink500,
            ),
          ),
        ),
        if (on)
          for (final p in PersonaId.values)
            Padding(
              padding: const EdgeInsetsDirectional.only(start: 4),
              child: WainChip(
                key: ValueKey('persona-${p.name}'),
                label: kPersonas[p]!.nameAr,
                active: state.persona == p,
                onTap: () {
                  if (state.persona == p) return;
                  state.setPersona(p);
                  voice.speak(helloParts(p));
                },
              ),
            ),
      ],
    );
  }
}

final _sectionHeading = wainText(
  WainText.base,
  weight: FontWeight.w600,
  color: WainColors.ink800,
);

class _Suggestions extends StatelessWidget {
  final ValueChanged<String> onPick;
  const _Suggestions({required this.onPick});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('شنو تدوّر؟', style: _sectionHeading),
        const SizedBox(height: 4),
        ChipRail(
          children: [
            for (final s in _suggestions)
              WainChip(label: s, active: false, onTap: () => onPick(s)),
          ],
        ),
      ],
    );
  }
}

/// The empty box's other ways on, as on the web: call شوق (a way to her tab's
/// button, not a second one), browse by category, or start from the featured.
class _EmptyWaysOn extends StatelessWidget {
  const _EmptyWaysOn();

  @override
  Widget build(BuildContext context) {
    final featured = featuredPlaces().take(6).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 10,
          runSpacing: 8,
          children: [
            Text(
              'تبي تحكي بدال ما تكتب؟',
              style: wainText(WainText.sm, color: WainColors.ink700),
            ),
            FilledButton.icon(
              key: const ValueKey('search-call-link'),
              onPressed: () => context.go('/callcenter'),
              style: FilledButton.styleFrom(
                backgroundColor: WainColors.ink900,
                foregroundColor: Colors.white,
                shape: const StadiumBorder(),
                minimumSize: const Size(48, 48),
              ),
              icon: WainSvg.icon('call', size: 18, color: Colors.white),
              label: const Text('كلّم شوق'),
            ),
          ],
        ),
        const SizedBox(height: 16),
        Text('دوّر بالتصنيف', style: _sectionHeading),
        const SizedBox(height: 4),
        ChipRail(
          children: [
            for (final c in kCategories)
              WainChip(
                key: ValueKey('search-category-${c.id}'),
                label: c.ar,
                active: false,
                onTap: () => context.go('/explore?category=${c.id}'),
              ),
          ],
        ),
        const SizedBox(height: 20),
        Text('أماكن ما ينقال لها لا', style: _sectionHeading),
        const SizedBox(height: 12),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          padding: EdgeInsets.zero,
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: cardsAbreast(context, 2),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            mainAxisExtent: placeCardExtent(context),
          ),
          itemCount: featured.length,
          itemBuilder: (_, i) => PlaceCard(place: featured[i]),
        ),
      ],
    );
  }
}

class _AnswerLine extends StatelessWidget {
  final String text;

  /// The question, for «كمّل مع سالم» — the same question, in his chat.
  final String query;

  /// «رسّلها للربع» for the place she named — none when she named none.
  final VoidCallback? onShare;

  /// «كمّل مع سالم», just before his chat opens: whether the question came
  /// from her call, for the job it carries.
  final void Function(bool fromCall) onToSalem;
  const _AnswerLine({
    required this.text,
    required this.query,
    required this.onShare,
    required this.onToSalem,
  });

  @override
  Widget build(BuildContext context) => Container(
    key: const ValueKey('search-answer'),
    margin: const EdgeInsets.only(bottom: 12),
    padding: const EdgeInsets.all(16),
    // The site's one box (ShouqAnswer.tsx): white, its line, the outer corner
    // and the xs shadow. Her face on the sun says whose it is.
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(WainRadius.s3xl),
      border: Border.all(color: WainColors.line),
      boxShadow: WainShadows.xs,
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 32,
              height: 32,
              margin: const EdgeInsets.only(top: 2),
              alignment: Alignment.center,
              decoration: const BoxDecoration(
                color: WainColors.sun300,
                shape: BoxShape.circle,
              ),
              child: WainSvg.icon('shouq', size: 20, color: WainColors.ink900),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    CallCopy.name,
                    style: wainText(
                      WainText.xs,
                      weight: FontWeight.w600,
                      color: WainColors.ink500,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    text,
                    style: wainText(
                      WainText.sm,
                      weight: FontWeight.w600,
                      color: WainColors.ink900,
                      height: 1.6,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        // Where to go from her answer, as on the web (3 October): send the
        // place she named to the group — the share panel is a screen further
        // down, unmentioned — or carry on with سالم, the same question typed,
        // with his memory of it.
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (onShare != null)
              FilledButton.icon(
                key: const ValueKey('answer-share'),
                onPressed: onShare,
                style: primaryButton(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                ),
                icon: WainSvg.icon('send', size: 16, color: Colors.white),
                label: const Text('رسّلها للربع'),
              ),
            OutlinedButton(
              key: const ValueKey('answer-salem'),
              // Whether the question came from her call (the search a call's
              // show_places opened) or from this box — his chat says which.
              // Only HER call counts, as `canContinueWithSalem` already says: a
              // call with him opens this screen too (his agent call's
              // show_places does; his free call did until 2 December), and his
              // chat then said «من مكالمتك مع شوق» — and told his agent so — of
              // a call that was with him.
              onPressed: () {
                final call = context.read<CallController?>();
                final fromCall =
                    call != null &&
                    call.lastQuery == query &&
                    call.persona == CallPersona.shouq;
                onToSalem(fromCall);
                openTab(
                  GoRouter.of(context),
                  salemHandoff(query, from: fromCall ? 'call' : 'shouq'),
                );
              },
              style: secondaryButton(
                padding: const EdgeInsets.symmetric(horizontal: 16),
              ),
              child: const Text(CallCopy.toSalem),
            ),
          ],
        ),
      ],
    ),
  );
}

class _ResultRow extends StatelessWidget {
  final SearchHit hit;
  final bool active;
  final ValueChanged<String> onHover;
  const _ResultRow({
    required this.hit,
    required this.active,
    required this.onHover,
  });

  /// Web URLs → app routes: `/places/<slug>/`, `/explore/?category=…`, pages.
  String get _route {
    final u = Uri.parse(hit.doc.url);
    final path = u.path.length > 1 && u.path.endsWith('/')
        ? u.path.substring(0, u.path.length - 1)
        : u.path;
    return u.replace(path: path).toString();
  }

  @override
  Widget build(BuildContext context) {
    final doc = hit.doc;
    final place = doc.kind == 'place' ? getPlace(doc.id.substring(6)) : null;
    return Padding(
      // The result, not the same name in the hangout panel below it — the
      // simulator suite taps this one (integration_test/app_test.dart).
      key: ValueKey('result-${doc.id}'),
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        container: true,
        button: true,
        child: Material(
          // The place the map and the share panel are on, too: a black line and a
          // touch of the sun, as on the web.
          color: active ? WainColors.sun100 : Colors.white,
          borderRadius: BorderRadius.circular(WainRadius.s2xl),
          child: InkWell(
            borderRadius: BorderRadius.circular(WainRadius.s2xl),
            onTap: () => _route.startsWith('/places/')
                ? context.push(_route)
                // A category row is another list, not a page over this one.
                : context.go(_route),
            child: Ink(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(WainRadius.s2xl),
                border: Border.all(
                  color: active ? WainColors.ink900 : WainColors.line,
                ),
              ),
              padding: const EdgeInsets.all(8),
              child: Row(
                children: [
                  _Thumb(doc: doc, place: place),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // What it is comes after its name, and under it where
                        // the two do not fit one line: beside it, in large
                        // words, every result was «مقاهي المبار…».
                        Wrap(
                          spacing: 8,
                          runSpacing: 2,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Marked(
                              doc.title,
                              matched: hit.matched,
                              maxLines: 3,
                              style: wainText(
                                WainText.base,
                                weight: FontWeight.w600,
                                color: WainColors.ink900,
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: WainColors.sand100,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(
                                _kindLabel[doc.kind] ?? '',
                                style: wainText(
                                  WainText.xs,
                                  weight: FontWeight.w600,
                                  color: WainColors.ink600,
                                ),
                              ),
                            ),
                            // Beside the arrow it took the name's room in large
                            // words: «الترفيهي|ة».
                            if (place?.closed != null) const ClosedPill(),
                          ],
                        ),
                        const SizedBox(height: 2),
                        Marked(
                          doc.subtitle,
                          matched: hit.matched,
                          maxLines: 2,
                          style: wainText(
                            WainText.xs,
                            color: WainColors.ink500,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  WainSvg.icon('go', size: 16, color: WainColors.ink400),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

const _kindLabel = {
  'place': 'مكان',
  'category': 'تصنيف',
  'area': 'منطقة',
  'page': 'صفحة',
};

/// What the result is, on the one ground every tile has: the place's drawing,
/// its category's icon, a pin for an area.
class _Thumb extends StatelessWidget {
  final SearchDoc doc;
  final Place? place;
  const _Thumb({required this.doc, required this.place});

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(WainRadius.xl);
    if (place != null) {
      return ClipRRect(
        borderRadius: radius,
        child: PlaceMark(place: place!, tile: 44, mark: 32),
      );
    }
    final category = doc.kind == 'category'
        ? kCategories.where((c) => c.id == doc.category).firstOrNull
        : null;
    return Container(
      width: 44,
      height: 44,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: kPlaceTint, borderRadius: radius),
      child: category != null
          ? WainSvg(
              'assets/art/cat-icon/${category.icon}.svg',
              size: 24,
              color: kPlaceInk,
            )
          : WainSvg.icon(
              doc.kind == 'area' ? 'pinsolid' : 'compass',
              size: 20,
              color: kPlaceInk,
            ),
    );
  }
}

/// The ways on from a dead end: browse by category, or call شوق.
///
/// Only those. A compass and «ما لقينا شي عن «…»» headed it, straight under
/// her «ما لقيت شي بهالكلمة» — the same news twice (22 December, on request;
/// the web's box lost the same two).
class _DeadEnd extends StatelessWidget {
  const _DeadEnd();

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey('search-dead-end'),
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 16),
      decoration: BoxDecoration(
        color: WainColors.sand100,
        borderRadius: BorderRadius.circular(WainRadius.s3xl),
        border: Border.all(color: WainColors.lineStrong),
      ),
      child: Column(
        children: [
          Text(
            'دوّر بالتصنيف',
            style: wainText(
              WainText.sm,
              weight: FontWeight.w600,
              color: WainColors.ink700,
            ),
          ),
          const SizedBox(height: 12),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final c in kCategories)
                CategoryChip(
                  category: c,
                  active: false,
                  onTap: () => context.go('/explore?category=${c.id}'),
                ),
            ],
          ),
          const SizedBox(height: 16),
          // A way to her tab's call button, not a second one (1 October).
          FilledButton.icon(
            key: const ValueKey('dead-end-call-link'),
            onPressed: () => context.go('/callcenter'),
            style: primaryButton(),
            icon: WainSvg.icon('call', size: 18, color: Colors.white),
            label: const Text('كلّم شوق'),
          ),
          const SizedBox(height: 12),
          TextButton(
            onPressed: () => context.go('/explore'),
            child: const Text('شوف كل الأماكن'),
          ),
          TextButton(
            onPressed: () => context.push('/add'),
            child: const Text('سجّل مكانك مجاناً'),
          ),
        ],
      ),
    );
  }
}
