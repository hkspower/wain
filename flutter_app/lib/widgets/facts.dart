/// What is true about going to a place, the cafés, and what is on in Kuwait, as
/// they are drawn: the ports of `PlaceFacts.tsx`, `ClosedPill.tsx` and
/// `Told.tsx`. The records are in data/facts.g.dart, her words for them in
/// data/told.dart; a line nobody could prove is not here.
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/facts.dart';
import '../data/facts.g.dart';
import '../data/models.dart';
import '../data/text_kit.dart';
import '../data/told.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import 'layout.dart';
import 'svg.dart';

/// A phone number, an account, a site or a map, in the app that has it. A phone
/// with nothing to open one says so instead of doing nothing.
Future<void> openOut(BuildContext context, String url) async {
  HapticFeedback.selectionClick();
  final messenger = ScaffoldMessenger.maybeOf(context);
  var opened = false;
  try {
    opened = await launchUrl(
      Uri.parse(url),
      mode: LaunchMode.externalApplication,
    );
  } catch (_) {
    /* nothing on this phone opens it */
  }
  if (!opened) {
    messenger?.showSnackBar(
      const SnackBar(content: Text('ما قدرنا نفتح الرابط بهالجهاز.')),
    );
  }
}

const List<String> _months = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', //
  'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

/// «2026-12» → «ديسمبر ٢٠٢٦».
String monthAr(String checked) {
  final [y, m, ...] = checked.split('-');
  return '${_months[int.parse(m) - 1]} ${toArabicDigits(y)}';
}

/// Its phone, its account, its own site: what can be pressed.
class FactLinks extends StatelessWidget {
  final PlaceFacts facts;
  final String name;
  const FactLinks({super.key, required this.facts, required this.name});

  static bool any(PlaceFacts f) =>
      f.number != null || f.instagram != null || f.website != null;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 6,
    children: [
      if (facts.number case final number?)
        _Pill(
          key: const ValueKey('fact-phone'),
          icon: 'phone',
          label: toArabicDigits(number),
          says: 'اتصل على $name',
          url: telUrl(number),
        ),
      if (facts.instagram case final handle?)
        _Pill(
          key: const ValueKey('fact-instagram'),
          icon: 'instagram',
          label: 'انستقرام',
          says: 'انستقرام $name',
          url: instagramUrl(handle),
        ),
      if (facts.website case final site?)
        _Pill(
          key: const ValueKey('fact-website'),
          icon: 'globe',
          label: 'الموقع',
          says: 'موقع $name',
          url: site,
        ),
    ],
  );
}

class _Pill extends StatelessWidget {
  final String icon;
  final String label;
  final String says;
  final String url;
  const _Pill({
    super.key,
    required this.icon,
    required this.label,
    required this.says,
    required this.url,
  });

  @override
  Widget build(BuildContext context) => Semantics(
    link: true,
    label: says,
    excludeSemantics: true,
    onTap: () => openOut(context, url),
    child: HitArea(
      onTap: () => openOut(context, url),
      child: Material(
        color: Colors.white,
        shape: const StadiumBorder(
          side: BorderSide(color: WainColors.lineControl),
        ),
        child: InkWell(
          customBorder: const StadiumBorder(),
          onTap: () => openOut(context, url),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                WainSvg.icon(icon, size: 16, color: WainColors.ink900),
                const SizedBox(width: 6),
                Text(
                  label,
                  // A phone number reads left to right in a line of Arabic.
                  textDirection: icon == 'phone' ? TextDirection.ltr : null,
                  style: wainText(
                    WainText.sm,
                    weight: FontWeight.w600,
                    color: WainColors.ink900,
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

/// «قبل لا تطلع»: is it open, when, what it costs and who to ring. Nothing at
/// all when nothing could be proved, or when it has closed.
class PlaceFactsBox extends StatelessWidget {
  final Place place;
  const PlaceFactsBox({super.key, required this.place});

  static bool has(Place place) {
    final f = placeFacts(place.slug);
    return f != null &&
        f.status != 'closed' &&
        place.closed == null &&
        (f.hoursAr != null ||
            f.entryAr != null ||
            f.noteAr != null ||
            FactLinks.any(f));
  }

  @override
  Widget build(BuildContext context) {
    if (!has(place)) return const SizedBox.shrink();
    final f = placeFacts(place.slug)!;
    final rows = [
      if (f.hoursAr != null) ('clock', 'الأوقات', keepTimes(f.hoursAr!)),
      if (f.entryAr != null) ('ticket', 'الدخول', f.entryAr!),
    ];
    return Panel(
      key: const ValueKey('place-facts'),
      radius: WainRadius.s3xl,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    'قبل لا تطلع',
                    style: wainText(
                      WainText.lg,
                      weight: FontWeight.w700,
                      color: WainColors.ink900,
                    ),
                  ),
                ),
              ),
              // «فاتح» is what every other place is: only the ones that are not
              // simply open say what they are.
              if (f.status != 'open')
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 2,
                  ),
                  decoration: const ShapeDecoration(
                    color: WainColors.sun300,
                    shape: StadiumBorder(),
                  ),
                  child: Text(
                    kStatusAr[f.status]!,
                    style: wainText(
                      WainText.xs,
                      weight: FontWeight.w600,
                      color: WainColors.ink900,
                    ),
                  ),
                ),
            ],
          ),
          for (final (i, (icon, name, value)) in rows.indexed) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: MergeSemantics(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    WainSvg.icon(icon, size: 20, color: WainColors.ink900),
                    const SizedBox(width: 8),
                    Text(
                      name,
                      style: wainText(
                        WainText.sm,
                        weight: FontWeight.w600,
                        color: WainColors.ink900,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        value,
                        textAlign: TextAlign.end,
                        style: wainText(WainText.sm, height: 1.6),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          if (f.noteAr != null)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(top: 8),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: WainColors.sun100,
                borderRadius: BorderRadius.circular(WainRadius.s2xl),
              ),
              child: Text(
                keepTimes(f.noteAr!),
                style: wainText(
                  WainText.sm,
                  color: WainColors.ink900,
                  height: 1.6,
                ),
              ),
            ),
          if (FactLinks.any(f))
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: FactLinks(facts: f, name: place.nameAr),
            ),
          const SizedBox(height: 8),
          Text(
            'تأكدنا منها آخر مرة بـ${monthAr(f.checked)}. برمضان والأعياد تتغيّر الأوقات.',
            style: wainText(WainText.xs, color: WainColors.ink500),
          ),
        ],
      ),
    );
  }
}

// ── the cafés, and what is on ──────────────────────────────────────────────

/// A titled panel of rows with «وريني الباقي» under the first few.
class _Rows extends StatefulWidget {
  final String icon;
  final String title;
  final String? under;
  final int first;
  final List<Widget> rows;
  const _Rows({
    required this.icon,
    required this.title,
    this.under,
    required this.first,
    required this.rows,
  });

  @override
  State<_Rows> createState() => _RowsState();
}

class _RowsState extends State<_Rows> {
  bool _all = false;

  @override
  Widget build(BuildContext context) {
    final drawn = _all ? widget.rows : widget.rows.take(widget.first).toList();
    final left = widget.rows.length - drawn.length;
    return Panel(
      radius: WainRadius.s3xl,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              WainSvg.icon(widget.icon, size: 20, color: WainColors.ink900),
              const SizedBox(width: 8),
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    widget.title,
                    style: wainText(
                      WainText.lg,
                      weight: FontWeight.w700,
                      color: WainColors.ink900,
                    ),
                  ),
                ),
              ),
            ],
          ),
          if (widget.under != null)
            Text(
              widget.under!,
              style: wainText(WainText.xs, color: WainColors.ink500),
            ),
          const SizedBox(height: 4),
          for (final (i, row) in drawn.indexed) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: row,
            ),
          ],
          if (left > 0)
            SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                key: const ValueKey('rows-more'),
                style: secondaryButton(minHeight: 44),
                onPressed: () => setState(() => _all = true),
                child: Text('وريني الباقي (${toArabicDigits(left)})'),
              ),
            ),
        ],
      ),
    );
  }
}

/// A round button beside a row.
class _Round extends StatelessWidget {
  final String icon;
  final String says;
  final String url;
  final Color color;
  const _Round({
    required this.icon,
    required this.says,
    required this.url,
    this.color = WainColors.ink900,
  });

  @override
  Widget build(BuildContext context) => Semantics(
    link: true,
    label: says,
    excludeSemantics: true,
    onTap: () => openOut(context, url),
    child: SizedBox.square(
      dimension: 48,
      child: Material(
        color: Colors.white,
        shape: const CircleBorder(
          side: BorderSide(color: WainColors.lineControl),
        ),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: () => openOut(context, url),
          child: Center(child: WainSvg.icon(icon, size: 20, color: color)),
        ),
      ),
    ),
  );
}

/// Cafés as rows: they have no page here, so the row opens the map on them.
class CafeRows extends StatelessWidget {
  final String title;
  final List<Cafe> list;
  final int first;
  const CafeRows({
    super.key,
    required this.title,
    required this.list,
    this.first = 5,
  });

  @override
  Widget build(BuildContext context) => _Rows(
    icon: 'cup',
    title: title,
    under: 'مو من دليل وين، بس كانت فاتحة بـ٢٠٢٦.',
    first: first,
    rows: [
      for (final c in list)
        Row(
          key: ValueKey('cafe-${c.id}'),
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Its name as Kuwait writes it, and as its sign does.
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.end,
                    spacing: 6,
                    children: [
                      Text(
                        c.nameAr ?? c.name,
                        style: wainText(
                          WainText.base,
                          weight: FontWeight.w600,
                          color: WainColors.ink900,
                        ),
                      ),
                      if (c.nameAr != null)
                        Text(
                          c.name,
                          textDirection: TextDirection.ltr,
                          style: wainText(
                            WainText.xs,
                            color: WainColors.ink500,
                          ),
                        ),
                    ],
                  ),
                  Text(
                    [c.areaAr, ?c.atAr].join('، '),
                    style: wainText(WainText.xs, color: WainColors.ink600),
                  ),
                  Text(c.knownForAr, style: wainText(WainText.sm)),
                  if (c.hoursAr != null)
                    Text(
                      keepTimes(c.hoursAr!),
                      style: wainText(WainText.xs, color: WainColors.ink600),
                    ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            if (c.instagram != null) ...[
              _Round(
                icon: 'instagram',
                says: 'انستقرام ${c.nameAr ?? c.name}',
                url: instagramUrl(c.instagram!),
              ),
              const SizedBox(width: 8),
            ],
            _Round(
              icon: 'pinsolid',
              says: '${c.nameAr ?? c.name} على خرائط قوقل',
              url: cafeMapsUrl(c),
              color: WainColors.coral600,
            ),
          ],
        ),
    ],
  );
}

/// What is on, as rows. One in a place of ours opens its page.
class TrendRows extends StatelessWidget {
  final String title;
  final List<Trend> list;
  final int first;
  final void Function(String slug)? onPlace;

  /// Kuwait's day, for a test.
  final String? today;
  const TrendRows({
    super.key,
    required this.title,
    required this.list,
    this.first = 5,
    this.onPlace,
    this.today,
  });

  @override
  Widget build(BuildContext context) {
    final day = today ?? kuwaitDay();
    return _Rows(
      icon: 'trend',
      title: title,
      first: first,
      rows: [
        for (final t in list)
          Row(
            key: ValueKey('trend-${t.id}'),
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TrendDay(trend: t, today: day),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      t.titleAr,
                      style: wainText(
                        WainText.base,
                        weight: FontWeight.w600,
                        color: WainColors.ink900,
                      ),
                    ),
                    if (t.whenAr != null)
                      Text(
                        t.whenAr!,
                        style: wainText(WainText.sm, color: WainColors.ink900),
                      ),
                    if (t.placeSlug != null && onPlace != null)
                      InkWell(
                        key: ValueKey('trend-place-${t.id}'),
                        onTap: () => onPlace!(t.placeSlug!),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: Text(t.whereAr, style: linkText(WainText.sm)),
                        ),
                      )
                    else
                      Text(
                        t.whereAr,
                        style: wainText(WainText.sm, color: WainColors.ink600),
                      ),
                    Text(t.whatAr, style: wainText(WainText.sm)),
                  ],
                ),
              ),
              if ((t.url ??
                      (t.instagram == null ? null : instagramUrl(t.instagram!)))
                  case final url?) ...[
                const SizedBox(width: 8),
                _Round(
                  icon: t.url != null ? 'open' : 'instagram',
                  says: '${t.titleAr} — التفاصيل',
                  url: url,
                ),
              ],
            ],
          ),
      ],
    );
  }
}

/// A torn-off calendar page for something that has not started, «الحين» for
/// what is on already.
class TrendDay extends StatelessWidget {
  final Trend trend;
  final String today;
  final double size;
  const TrendDay({
    super.key,
    required this.trend,
    required this.today,
    this.size = 48,
  });

  @override
  Widget build(BuildContext context) {
    final from = trend.from;
    final dated = from != null && from.compareTo(today) >= 0;
    final [_, m, d, ...] = (from ?? today).split('-');
    // What it says is in the words beside it.
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        padding: const EdgeInsets.all(2),
        decoration: BoxDecoration(
          color: WainColors.sun300,
          borderRadius: BorderRadius.circular(WainRadius.s2xl),
        ),
        // It keeps its size, so its words fit it whatever size the phone's are.
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: dated
              ? Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      toArabicDigits(int.parse(d)),
                      style: wainText(
                        WainText.lg,
                        weight: FontWeight.w700,
                        color: WainColors.ink900,
                        height: 1.1,
                      ),
                    ),
                    Text(
                      from == today ? 'اليوم' : _months[int.parse(m) - 1],
                      style: wainText(
                        WainText.s2xs,
                        weight: FontWeight.w600,
                        color: WainColors.ink900,
                        height: 1.2,
                      ),
                    ),
                  ],
                )
              : Text(
                  'الحين',
                  style: wainText(
                    WainText.xs,
                    weight: FontWeight.w700,
                    color: WainColors.ink900,
                  ),
                ),
        ),
      ),
    );
  }
}

/// Whatever an answer brought with it, under her card or his words.
class ToldRows extends StatelessWidget {
  final Told told;

  /// The name of the place a fact was asked about.
  final String? name;
  final int first;
  final void Function(String slug)? onPlace;
  const ToldRows({
    super.key,
    required this.told,
    this.name,
    this.first = 5,
    this.onPlace,
  });

  /// Whether it draws anything, so nobody leaves a gap for it.
  static bool any(Told told) =>
      told.cafes != null ||
      told.trends != null ||
      (told.fact?.facts != null && FactLinks.any(told.fact!.facts!));

  @override
  Widget build(BuildContext context) {
    if (told.cafes case final c?) {
      return CafeRows(title: c.title, list: c.list, first: first);
    }
    if (told.trends case final t?) {
      return TrendRows(
        title: t.title,
        list: t.list,
        first: first,
        onPlace: onPlace,
      );
    }
    final facts = told.fact?.facts;
    if (facts != null && name != null && FactLinks.any(facts)) {
      return FactLinks(facts: facts, name: name!);
    }
    return const SizedBox.shrink();
  }
}
