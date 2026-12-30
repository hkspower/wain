import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../data/answer_order.dart';
import '../data/catalogue.dart';
import '../data/categories.g.dart';
import '../data/models.dart';
import '../data/places.g.dart';
import '../data/search.dart';
import '../data/text_kit.dart';
import '../map/pins.dart' show kNameMaxScale;
import '../map/wain_map.dart';
import '../share/directions.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/art.dart';
import '../widgets/category_chip.dart';
import '../widgets/closed_pill.dart';
import '../widgets/layout.dart';
import '../widgets/svg.dart';

/// «الخريطة»: every place, a category of them, or the ones a question found, on
/// a map that fills the screen, with a row of cards to swipe through at its
/// foot (`MapView.tsx`).
///
/// The cards and the pins are one selection: a pin brings its card forward, and
/// the card the row stops on brings its pin into view. Opening this tab is the
/// visitor asking for the live map, which is the condition wain_map.dart sets
/// for using those tiles at all, so there is no «حرّك الخريطة» on it.
///
/// The site's map has a «موقعي» button and this one does not: it needs a
/// permission the app has never asked a phone for (README).
class MapScreen extends StatefulWidget {
  /// `?category=` and `?q=`, the site's own: a link to either lands on it.
  final String? category;
  final String query;
  const MapScreen({super.key, this.category, this.query = ''});

  @override
  State<MapScreen> createState() => _MapScreenState();
}

/// A card's width at the most, what a narrow phone keeps for the two beside it,
/// and the least it is tall: the site's own.
const double _cardWidth = 304;
const double _cardPeek = 72;
const double _cardHeight = 92;

/// A name on a card is one line, as on the site, and two in larger text, where
/// one held «أبراج الكو…».
int _nameLines(TextScaler text) => text.scale(1) > 1.05 ? 2 : 1;

class _MapScreenState extends State<MapScreen> {
  late String? _category = _known(widget.category);
  late String _query = widget.query.trim();
  String? _picked;

  PageController? _row;

  /// The row is being moved by a pin, so what it passes is not a choice.
  bool _driving = false;

  static String? _known(String? id) =>
      kCategories.any((c) => c.id == id) ? id : null;

  late List<Place> _places = _find();

  /// Something is always picked, or nothing would say that the card in front and
  /// the big pin are the same place.
  int get _current => math.max(0, _places.indexWhere((p) => p.slug == _picked));

  /// A question's places in the order her answer gives them, the one the list
  /// is in too; otherwise a category, or all of them.
  List<Place> _find() {
    if (_query.isEmpty) return filterPlaces(kPlaces, category: _category);
    final read = readQuestion(_query);
    final ordered = answerOrder(
      _query,
      read.social != null
          ? const []
          : search(read.query, searchIndex, limit: 40),
      searchIndex,
      kPlaces,
      kuwaitClock(),
    );
    return [
      for (final h in ordered.hits)
        if (h.doc.kind == 'place') ?getPlace(h.doc.id.substring(6)),
    ];
  }

  /// A new set starts at the place already picked if it is in it, or at its
  /// first.
  void _ask({String? category, String query = ''}) {
    _category = category;
    _query = query;
    _places = _find();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final row = _row;
      if (!mounted || row == null || !row.hasClients) return;
      _driving = true;
      row.jumpToPage(_current);
      _driving = false;
    });
  }

  /// The tab keeps its state, so a new address arrives as new props on it.
  @override
  void didUpdateWidget(MapScreen old) {
    super.didUpdateWidget(old);
    if (widget.category != old.category || widget.query != old.query) {
      _ask(category: _known(widget.category), query: widget.query.trim());
    }
  }

  @override
  void dispose() {
    _row?.dispose();
    super.dispose();
  }

  /// A pin was tapped: its card comes forward.
  void _pick(String? slug) {
    if (slug == null) return;
    setState(() => _picked = slug);
    final row = _row;
    final to = _current;
    if (row == null || !row.hasClients) return;
    final from = row.page?.round() ?? 0;
    if (from == to) return;
    _driving = true;
    // Next to it, then to it: forty cards going past is not a way to get there.
    if ((from - to).abs() > 3) row.jumpToPage(to > from ? to - 1 : to + 1);
    if (MediaQuery.disableAnimationsOf(context)) {
      row.jumpToPage(to);
      _driving = false;
      return;
    }
    row
        .animateToPage(
          to,
          duration: const Duration(milliseconds: 260),
          curve: Curves.easeOut,
        )
        .whenComplete(() => _driving = false);
  }

  void _swiped(int i) {
    if (_driving || i >= _places.length) return;
    HapticFeedback.selectionClick();
    setState(() => _picked = _places[i].slug);
  }

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final fraction = math.min(
      1.0,
      (math.min(_cardWidth, width - _cardPeek) + 8) / width,
    );
    if (_row == null || _row!.viewportFraction != fraction) {
      final old = _row;
      _row = PageController(
        viewportFraction: fraction,
        initialPage: _places.isEmpty ? 0 : _current,
      );
      if (old != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
      }
    }
    // The name, the area and the rating, as tall as the phone's text size makes
    // them, up to where the names on the map stop: the map is over the cards.
    final text = MediaQuery.textScalerOf(context)
        .clamp(maxScaleFactor: kNameMaxScale);
    final card = math.max(
      _cardHeight,
      24 +
          text.scale(WainText.base) *
              WainText.leading['base']! *
              _nameLines(text) +
          text.scale(WainText.xs) * WainText.leading['xs']! * 2,
    );
    final foot = _places.isEmpty ? 0.0 : card + 8 + 12;
    final whole = _query.isEmpty && _category == null;
    final current = _places.isEmpty ? null : _places[_current];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: pageGutter(context).copyWith(top: 2, bottom: 2),
          child: Semantics(
            container: true,
            label: 'أي أماكن على الخريطة',
            explicitChildNodes: true,
            child: ChipRail(
              show: _query.isNotEmpty
                  ? 0
                  : (_category == null
                        ? 0
                        : 1 + kCategories.indexWhere((c) => c.id == _category)),
              children: [
                // A question's answer: said, and taken off by a tap.
                if (_query.isNotEmpty)
                  WainChip(
                    key: const ValueKey('map-query'),
                    label: _query,
                    active: true,
                    trailing: WainSvg.icon(
                      'close',
                      size: 14,
                      color: Colors.white,
                    ),
                    onTap: () => setState(_ask),
                  )
                else
                  CategoryChip(
                    key: const ValueKey('map-category-all'),
                    active: _category == null,
                    onTap: () => setState(_ask),
                  ),
                for (final c in kCategories)
                  CategoryChip(
                    key: ValueKey('map-category-${c.id}'),
                    category: c,
                    active: _category == c.id,
                    onTap: () => setState(() => _ask(category: c.id)),
                  ),
              ],
            ),
          ),
        ),
        const Divider(height: 1, color: WainColors.line),
        Expanded(
          child: Stack(
            children: [
              Positioned.fill(
                child: WainMap(
                  key: const ValueKey('map-tab'),
                  places: _places,
                  activeSlug: current?.slug,
                  onActive: _pick,
                  onOpen: (p) => context.push('/places/${p.slug}'),
                  height: null,
                  live: true,
                  foot: foot,
                  start: whole ? kTown : null,
                ),
              ),
              if (current == null)
                _Nothing(query: _query)
              else
                // The picked card in the middle and the edges of the two beside
                // it, which is what says there are more.
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 12,
                  height: card,
                  child: Semantics(
                    container: true,
                    label: 'الأماكن على الخريطة',
                    explicitChildNodes: true,
                    child: PageView.builder(
                      key: const ValueKey('map-cards'),
                      controller: _row,
                      clipBehavior: Clip.none,
                      // A screen reader walks from one card to the next, and the
                      // map follows it.
                      allowImplicitScrolling: true,
                      onPageChanged: _swiped,
                      itemCount: _places.length,
                      itemBuilder: (context, i) => Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        child: MediaQuery.withClampedTextScaling(
                          maxScaleFactor: kNameMaxScale,
                          child: _MapCard(
                            place: _places[i],
                            active: identical(_places[i], current),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

/// A place in the row at the foot of the map: its drawing, its name, where it is
/// and the way there. The picked one has a black line and the sun round it.
class _MapCard extends StatelessWidget {
  final Place place;
  final bool active;
  const _MapCard({required this.place, required this.active});

  @override
  Widget build(BuildContext context) {
    void open() {
      HapticFeedback.selectionClick();
      context.push('/places/${place.slug}');
    }

    void go() {
      HapticFeedback.selectionClick();
      openDirections(place);
    }

    // The words keep their room on the narrowest phones; the drawing gives some.
    final narrow = MediaQuery.sizeOf(context).width < 360;
    final small = wainText(WainText.xs, color: WainColors.ink600);
    final facts = Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          place.nameAr,
          maxLines: _nameLines(MediaQuery.textScalerOf(context)),
          overflow: TextOverflow.ellipsis,
          style: wainText(
            WainText.base,
            weight: FontWeight.w600,
            color: WainColors.ink900,
          ),
        ),
        const SizedBox(height: 2),
        Row(
          children: [
            WainSvg.icon('pinsolid', size: 12, color: WainColors.coral600),
            const SizedBox(width: 4),
            Expanded(
              child: Text(
                place.areaAr,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: small,
              ),
            ),
          ],
        ),
        // Found by its name and nobody's outing: it says so, and is no way there.
        if (place.closed != null) ...[
          const SizedBox(height: 2),
          const ClosedPill(inLine: true),
        ] else if (place.rating != null) ...[
          const SizedBox(height: 2),
          Row(
            children: [
              WainSvg.icon('star', size: 12, color: WainColors.sun500),
              const SizedBox(width: 2),
              Text(
                toArabicNumber(place.rating!),
                style: small.copyWith(
                  fontWeight: FontWeight.w600,
                  color: WainColors.ink800,
                ),
              ),
            ],
          ),
        ],
      ],
    );

    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(WainRadius.s2xl),
        boxShadow: [
          if (active)
            const BoxShadow(color: WainColors.sun300, spreadRadius: 2),
          ...WainShadows.md,
        ],
      ),
      child: Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(WainRadius.s2xl),
          side: BorderSide(color: active ? WainColors.ink900 : WainColors.line),
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          children: [
            // The whole card opens the place; the way there stands over it.
            Positioned.fill(
              child: Semantics(
                container: true,
                button: true,
                selected: active,
                label:
                    '${place.nameAr} — ${place.areaAr}'
                    '${place.closed != null
                        ? '، مسكّر'
                        : place.rating == null
                        ? ''
                        : '، التقييم ${toArabicNumber(place.rating!)} من ٥'}',
                excludeSemantics: true,
                onTap: open,
                child: InkWell(
                  key: ValueKey('map-card-${place.slug}'),
                  onTap: open,
                  child: Padding(
                    padding: const EdgeInsetsDirectional.fromSTEB(
                      10,
                      10,
                      10 + 48 + 8,
                      10,
                    ),
                    child: Row(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(WainRadius.xl),
                          child: PlaceMark(
                            place: place,
                            tile: narrow ? 56 : 68,
                            mark: narrow ? 40 : 48,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(child: facts),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            if (place.closed == null)
              PositionedDirectional(
                end: 10,
                top: 0,
                bottom: 0,
                child: Center(
                  child: Semantics(
                    container: true,
                    button: true,
                    label: 'الاتجاهات إلى ${place.nameAr}',
                    excludeSemantics: true,
                    onTap: go,
                    child: Material(
                      color: WainColors.ink900,
                      shape: const CircleBorder(),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        key: ValueKey('map-directions-${place.slug}'),
                        onTap: go,
                        child: SizedBox.square(
                          dimension: 48,
                          child: Center(
                            child: WainSvg.icon(
                              'route',
                              size: 22,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// A question no place answers: said on the map, with the way to her answer.
class _Nothing extends StatelessWidget {
  final String query;
  const _Nothing({required this.query});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        margin: const EdgeInsets.all(24),
        padding: const EdgeInsets.all(20),
        constraints: const BoxConstraints(maxWidth: 320),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(WainRadius.s3xl),
          border: Border.all(color: WainColors.line),
          boxShadow: WainShadows.xs,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'ما فيه مكان على الخريطة لهالكلمة',
              textAlign: TextAlign.center,
              style: wainText(
                WainText.base,
                weight: FontWeight.w600,
                color: WainColors.ink900,
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: () =>
                  context.go('/search?q=${Uri.encodeQueryComponent(query)}'),
              style: primaryButton(),
              child: const Text('شوف جواب شوق'),
            ),
          ],
        ),
      ),
    );
  }
}
