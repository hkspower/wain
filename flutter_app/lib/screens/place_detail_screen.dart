import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/catalogue.dart';
import '../data/facts.dart';
import '../data/models.dart';
import '../map/wain_map.dart';
import '../orders/order_panel.dart';
import '../share/hangout.dart';
import '../share/hangout_panel.dart';
import '../share/invite_banner.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/closed_pill.dart';
import '../widgets/facts.dart';
import '../widgets/layout.dart';
import '../widgets/place_card.dart';
import '../widgets/place_header.dart';
import '../widgets/svg.dart';

/// A place: its header (drawing, name, facts, directions and share), the
/// invitation if a link carried one, the description, when to go and what is
/// there, contact, share, the map and similar places. The order panel renders
/// only for a place that accepts orders (docs/content.md counts them). With the
/// back end on that is enough; in WhatsApp mode the place also needs a WhatsApp
/// number (`OrderStore.channelFor`). The queue and registration stay out of the
/// app (order_api.dart).
class PlaceDetailScreen extends StatefulWidget {
  final Place place;

  /// The time a forwarded link carried, if any — and the day it was sent.
  final WhenId? invite;
  final String? day;

  /// Opened from a card's «رسّلها» (`?share=1`): scroll to the share panel.
  final bool share;
  const PlaceDetailScreen({
    super.key,
    required this.place,
    this.invite,
    this.day,
    this.share = false,
  });

  @override
  State<PlaceDetailScreen> createState() => _PlaceDetailScreenState();
}

class _PlaceDetailScreenState extends State<PlaceDetailScreen> {
  Place get place => widget.place;
  WhenId? get invite => widget.invite;

  /// The map, for an invitation's «شوفه على الخريطة» (the web's `#map`),
  /// and the share panel, for a card's «رسّلها» and a passed invitation's
  /// «اقترح وقت ثاني» (the web's `#share`).
  final _mapKey = GlobalKey();
  final _shareKey = GlobalKey();

  /// The neighbour pointed at on the map; none, and it is this place again.
  String? _pointed;

  void _showMap() => _reveal(_mapKey);
  void _showShare() => _reveal(_shareKey);

  void _reveal(GlobalKey key) {
    final ctx = key.currentContext;
    if (ctx == null) return;
    Scrollable.ensureVisible(
      ctx,
      alignment: 0.1,
      duration: MediaQuery.of(context).disableAnimations
          ? Duration.zero
          : const Duration(milliseconds: 300),
      curve: Curves.easeOut,
    );
  }

  @override
  void initState() {
    super.initState();
    if (widget.share) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _showShare();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final related = relatedPlaces(place);
    return ListView(
      padding: EdgeInsets.zero,
      children: [
        PageColumn(
          maxWidth: 896,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // No «استكشف / name» breadcrumb: the round back button is over
              // this box and falls back to /explore.
              PlaceHeader(place: place, onShare: _showShare),
              // «مسكّر» before everything else the page says, and none of what
              // sends anybody there: no invitation, no panel, no way (PlaceView).
              if (place.closed != null)
                _Closed(place.closed!, note: placeFacts(place.slug)?.noteAr),
              if (invite != null && place.closed == null)
                InviteBanner(
                  place: place,
                  when: invite!,
                  day: widget.day,
                  onShowMap: _showMap,
                  onPropose: _showShare,
                ),
              const SizedBox(height: 16),
              // Each block is a stop of its own for a screen reader. Loose text
              // joins up: the description, «أبرز ما فيه», the share panel and
              // the map's credit were read out as one, after the header.
              Semantics(
                container: true,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 520),
                  child: Text(
                    place.descriptionAr,
                    style: wainText(
                      WainText.base,
                      color: WainColors.ink600,
                      height: 1.7,
                    ),
                  ),
                ),
              ),
              // Is it open, when, what it costs, and who to ring: what anybody
              // checks before leaving the house (PlaceFacts.tsx).
              if (PlaceFactsBox.has(place)) ...[
                const SizedBox(height: 16),
                PlaceFactsBox(place: place),
              ],
              // When to go and what is there, before the panels: both decide
              // the outing. Price, setting and shisha are chips in the header.
              // Nobody plans a visit to one that has closed.
              if (place.closed == null) ...[
                SizedBox(height: PlaceFactsBox.has(place) ? 8 : 16),
                _InfoGrid(place: place),
              ],
              if (place.bioAr != null) ...[
                const SizedBox(height: 12),
                Text(
                  place.bioAr!,
                  style: wainText(
                    WainText.base,
                    color: WainColors.ink600,
                    height: 1.7,
                  ),
                ),
              ],
              _Contact(place: place),
              // Renders nothing unless the place accepts orders; in WhatsApp
              // mode it also needs a number (`OrderStore.channelFor`) —
              // PlaceView's order, between contact and share.
              OrderPanel(place: place),
              Semantics(
                key: _shareKey,
                container: true,
                child: ShareHangout(place: place),
              ),
              const SizedBox(height: 20),
              _Heading('map', 'وينه بالضبط؟', key: _mapKey, size: WainText.xl),
              const SizedBox(height: 10),
              // 1.25:1, the site's phone shape since 7 October: 240 was a strip
              // with the neighbours squeezed into its middle.
              LayoutBuilder(
                builder: (context, box) => WainMap(
                  // The three nearest, as before the fourth card: one farther
                  // place would zoom this one's own street away.
                  places: [place, ...related.take(3)],
                  about: place.slug,
                  activeSlug: _pointed ?? place.slug,
                  onActive: (s) => setState(() => _pointed = s),
                  onOpen: (p) => context.push('/places/${p.slug}'),
                  height: (box.maxWidth / 1.25).clamp(240.0, 420.0).toDouble(),
                ),
              ),
              // Said where it is acted on: someone reading this page is about to
              // drive there (PlaceMap.tsx).
              if (place.coordsUnverified && place.closed == null) ...[
                const SizedBox(height: 8),
                Semantics(
                  container: true,
                  child: Text(
                    '$kApproxPin، مو على الباب. زر «الاتجاهات» يوديك '
                    'للمكان نفسه بالاسم.',
                    style: wainText(WainText.xs, color: WainColors.ink600),
                  ),
                ),
              ],
              if (related.isNotEmpty) ...[
                const SizedBox(height: 28),
                Semantics(
                  container: true,
                  header: true,
                  child: Text(
                    'أماكن ثانية',
                    style: wainText(
                      WainText.xl,
                      weight: FontWeight.w700,
                      color: WainColors.ink900,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                GridView.count(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  // Four cards: a full row or two full rows, never a hole.
                  crossAxisCount: cardsAbreast(
                    context,
                    MediaQuery.sizeOf(context).width >= 760 ? 4 : 2,
                  ),
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  mainAxisExtent: placeCardExtent(context),
                  children: [
                    for (final p in related)
                      PlaceCard(place: p, awayKm: awayKm(place, p)),
                  ],
                ),
              ],
              const SizedBox(height: 24),
              Center(
                child: OutlinedButton.icon(
                  onPressed: () => context.go('/explore'),
                  icon: WainSvg.icon(
                    'back',
                    size: 16,
                    color: WainColors.ink700,
                  ),
                  label: Text(
                    'شوف كل الأماكن',
                    style: wainText(
                      WainText.base,
                      weight: FontWeight.w600,
                      color: WainColors.ink700,
                    ),
                  ),
                  style: secondaryButton(),
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ],
    );
  }
}

/// Business contact channels — absent on every shipped place today, rendered
/// when a registered business supplies them.
class _Contact extends StatelessWidget {
  final Place place;
  const _Contact({required this.place});

  @override
  Widget build(BuildContext context) {
    final items = <(String, String, Uri)>[
      if (place.phone != null)
        ('phone', place.phone!, Uri.parse('tel:${place.phone}')),
      if (place.instagram != null)
        (
          'instagram',
          '@${place.instagram}',
          Uri.parse('https://www.instagram.com/${place.instagram}/'),
        ),
      if (place.website != null && isHttpUrl(place.website!))
        ('globe', 'الموقع على النت', Uri.parse(place.website!)),
    ];
    if (items.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final (icon, label, uri) in items)
            ActionChip(
              avatar: WainSvg.icon(icon, size: 16, color: WainColors.ink700),
              label: Text(label, textDirection: TextDirection.ltr),
              onPressed: () =>
                  launchUrl(uri, mode: LaunchMode.externalApplication),
            ),
        ],
      ),
    );
  }
}

/// `isHttpUrl` from place-kit: only http(s) is safe to open from a record.
bool isHttpUrl(String v) {
  final u = Uri.tryParse(v);
  return u != null &&
      (u.scheme == 'http' || u.scheme == 'https') &&
      u.host.isNotEmpty;
}

/// That a place has closed, since when, and what stands there now.
class _Closed extends StatelessWidget {
  final String since;
  final String? note;
  const _Closed(this.since, {this.note});

  @override
  Widget build(BuildContext context) {
    const pill = ClosedPill(size: WainText.sm);
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          since,
          style: wainText(
            WainText.sm,
            weight: FontWeight.w600,
            color: WainColors.ink900,
            height: 1.6,
          ),
        ),
        if (note != null)
          Text(note!, style: wainText(WainText.sm, height: 1.6)),
      ],
    );
    // In large letters the words beside the pill had no room for a whole word.
    final large = MediaQuery.textScalerOf(context).scale(10) > 14;
    return Semantics(
      container: true,
      child: Container(
        key: const ValueKey('place-closed'),
        width: double.infinity,
        margin: const EdgeInsets.only(top: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(WainRadius.s3xl),
          border: Border.all(color: WainColors.line),
          boxShadow: WainShadows.xs,
        ),
        child: large
            ? Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [pill, const SizedBox(height: 8), words],
              )
            : Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  pill,
                  const SizedBox(width: 12),
                  Expanded(child: words),
                ],
              ),
      ),
    );
  }
}

class _InfoGrid extends StatelessWidget {
  final Place place;
  const _InfoGrid({required this.place});

  @override
  Widget build(BuildContext context) {
    final highlights = Panel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _Heading('best', 'شنو فيه؟', size: WainText.lg),
          const SizedBox(height: 8),
          Semantics(
            container: true,
            child: Column(
              children: [
                for (final h in place.highlightsAr)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 3),
                          child: WainSvg.icon(
                            'check',
                            size: 16,
                            color: WainColors.palm600,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            h,
                            style: wainText(
                              WainText.sm,
                              color: WainColors.ink600,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
    final facts = Panel(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          _Fact(icon: 'clock', name: 'أحسن وقت', value: place.bestTimeAr),
          const Divider(height: 1, thickness: 1, color: WainColors.line),
          _Fact(icon: 'calendar', name: 'الموسم', value: place.seasonAr),
        ],
      ),
    );
    return LayoutBuilder(
      builder: (context, c) {
        if (c.maxWidth >= 600) {
          return IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(child: facts),
                const SizedBox(width: 8),
                Expanded(child: highlights),
              ],
            ),
          );
        }
        return Column(children: [facts, const SizedBox(height: 8), highlights]);
      },
    );
  }
}

/// One line of «when to go»: what it is at the start, the answer at the end.
class _Fact extends StatelessWidget {
  final String icon;
  final String name;
  final String value;
  const _Fact({required this.icon, required this.name, required this.value});

  @override
  Widget build(BuildContext context) {
    // Under its name in large words: beside it «بعد الخامسة» was a column of its
    // own, with the last letter on a line by itself.
    final under = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final what = Text(
      name,
      style: wainText(
        WainText.sm,
        weight: FontWeight.w600,
        color: WainColors.ink900,
      ),
    );
    final answer = Text(
      value,
      textAlign: under ? TextAlign.start : TextAlign.end,
      style: wainText(WainText.sm, color: WainColors.ink600),
    );
    return MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            WainSvg.icon(icon, size: 20, color: WainColors.ink900),
            const SizedBox(width: 8),
            if (under)
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [what, answer],
                ),
              )
            else ...[
              what,
              const SizedBox(width: 12),
              Expanded(child: answer),
            ],
          ],
        ),
      ),
    );
  }
}

class _Heading extends StatelessWidget {
  final String icon;
  final String text;
  final double size;
  const _Heading(this.icon, this.text, {super.key, this.size = WainText.base});

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    header: true,
    child: Row(
      children: [
        WainSvg.icon(icon, size: 20, color: WainColors.ink900),
        const SizedBox(width: 8),
        Flexible(
          child: Text(
            text,
            style: wainText(
              size,
              weight: FontWeight.w600,
              color: WainColors.ink900,
            ),
          ),
        ),
      ],
    ),
  );
}
