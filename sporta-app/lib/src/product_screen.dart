import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app_scope.dart';
import 'bits.dart';
import 'facts.dart';
import 'home.dart';
import 'icon.dart';
import 'listing.dart';
import 'palette.dart';
import 'photo.dart';
import 'shop.dart';
import 'shop_words.dart';
import 'strings.dart';

/// At this many or fewer the page says how many are left.
const lowStock = 3;

/// One product: its photographs, what it costs, its sizes and colours, what it is made of, and the way into the bag.
class ProductScreen extends StatefulWidget {
  const ProductScreen({super.key, required this.slug, this.heroTag});
  final String slug;

  /// The tile the picture flies from.
  final String? heroTag;

  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  late String _slug = widget.slug;
  String? _size, _fit;
  bool _asked = false; // Add was pressed before a size was chosen
  int _photo = 0;
  final _sizes = GlobalKey();

  void _add(ShopProduct p) {
    final open = p.open;
    final size = _size ?? (p.sizes.length == 1 && open.length == 1 ? open.first.size : null);
    if (p.sizes.isNotEmpty && size == null) {
      HapticFeedback.heavyImpact();
      setState(() => _asked = true);
      final at = _sizes.currentContext;
      if (at != null) Scrollable.ensureVisible(at, alignment: 0.35, duration: const Duration(milliseconds: 260), curve: Curves.easeOut);
      return;
    }
    addToBag(context, p, size: size, fit: _fit);
  }

  /// Another colour is another product; the page changes to it in place, and Back still leads to where the shopper came from.
  void _goTo(ShopProduct p) {
    HapticFeedback.selectionClick();
    AppScope.of(context).app.shelf.look(p.slug);
    setState(() {
      _slug = p.slug;
      _photo = 0;
      _asked = false;
      if (p.size(_size)?.inStock != true) _size = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return ListenableBuilder(
      listenable: Listenable.merge([app.shop, app.shelf, app.bag]),
      builder: (context, _) {
        final data = app.shop.data;
        final p = data?[_slug];
        if (data == null || p == null) {
          return Scaffold(appBar: AppBar(), body: Empty(icon: SIcon.shirt, title: s.productGone, text: '', action: s.startShopping, onAction: () => app.go(Navigator.of(context), App.tabShop)));
        }
        return Scaffold(
          appBar: AppBar(
            actions: [
              Builder(
                builder: (at) => RoundButton(SIcon.share, label: s.share, onTap: () {
                  final box = at.findRenderObject() as RenderBox?;
                  app.share('${p.name(s.ar)}\n${app.api.base}/product/${p.slug}${s.ar ? '' : '?lang=en'}', box == null ? null : box.localToGlobal(Offset.zero) & box.size);
                }),
              ),
              RoundButton(
                app.shelf.has(p.slug) ? SIcon.heartFilled : SIcon.heart,
                label: app.shelf.has(p.slug) ? s.saved : s.save,
                color: app.shelf.has(p.slug) ? orange : Colors.white,
                onTap: () {
                  HapticFeedback.selectionClick();
                  app.shelf.toggle(p.slug);
                },
              ),
              Badge(
                isLabelVisible: app.bag.count > 0,
                label: Text(s.number(app.bag.count)),
                backgroundColor: orange,
                textColor: charcoal,
                offset: Offset(s.ar ? 4 : -4, 4),
                child: RoundButton(SIcon.bag, label: s.viewBag, onTap: () {
                  ScaffoldMessenger.maybeOf(context)?.hideCurrentSnackBar();
                  app.go(Navigator.of(context), App.tabBag);
                }),
              ),
              const SizedBox(width: 6),
            ],
          ),
          // Built whole, not as a lazy list: Add without a size must be able to lead back to the sizes from anywhere on the page.
          body: SingleChildScrollView(
            padding: const EdgeInsets.only(bottom: 32),
            physics: const BouncingScrollPhysics(),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: _page(context, data, p)),
          ),
          bottomNavigationBar: _buy(p),
        );
      },
    );
  }

  List<Widget> _page(BuildContext context, ShopData data, ShopProduct p) {
    final AppScope(:app, :s) = AppScope.of(context);
    final colours = data.colours(p);
    final fits = app.facts.fitsFor(slug: p.slug, category: p.category, nameEn: p.nameEn, ownerCut: p.fitCut);
    final fit = fits == null ? null : (fits.ids.contains(_fit) ? _fit : fits.standard);
    final brand = data.brand(p.brandSlug);
    final goes = data.goesWith(p, app.facts);
    final left = p.size(_size)?.left;
    void page(Widget w) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => w));
    Widget part(Widget child, [double top = 22]) => Padding(padding: EdgeInsets.fromLTRB(gutter, top, gutter, 0), child: child);
    Widget label(String text, [Widget? end]) => SizedBox(height: end == null ? 34 : 44, child: Row(children: [Expanded(child: Text(text, style: const TextStyle(fontWeight: FontWeight.w700))), if (end != null) end]));
    return [
      _photos(p),
      part(
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (p.brand(s.ar).isNotEmpty)
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: brand == null ? null : () => page(Listing(title: brand.name(s.ar), start: Filter(brand: brand.slug))),
              child: SizedBox(
                height: 44,
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text(p.brand(s.ar), style: const TextStyle(color: orange, fontWeight: FontWeight.w700, height: 1.4)),
                  if (brand != null) const Padding(padding: EdgeInsetsDirectional.only(start: 4), child: SportaIcon(SIcon.chevronRight, size: 14, color: orange, mirror: true)),
                ]),
              ),
            ),
          Semantics(header: true, child: Text(p.name(s.ar), style: heading(23, ar: s.ar))),
          const SizedBox(height: 8),
          Price(p, size: 21, showPercent: true),
        ]),
        p.brand(s.ar).isEmpty ? 16 : 6,
      ),
      if (colours.isNotEmpty) ...[
        part(label('${s.colour}${p.colour(s.ar) == null ? '' : ' · ${p.colour(s.ar)}'}')),
        SizedBox(
          height: 84,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: gutter),
            itemCount: colours.length,
            separatorBuilder: (_, __) => const SizedBox(width: 10),
            itemBuilder: (_, i) {
              final c = colours[i], on = c.slug == p.slug;
              return Pressable(
                label: '${c.colour(s.ar) ?? c.name(s.ar)}${c.soldOut ? ', ${s.soldOut}' : ''}',
                selected: on,
                onTap: on ? () {} : () => _goTo(c),
                child: Container(
                  width: 64,
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: on ? orange : Colors.white24, width: on ? 2 : 1)),
                  padding: const EdgeInsets.all(3),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Opacity(opacity: c.soldOut ? 0.45 : 1, child: Photo(c.card == null ? null : app.api.absolute(c.card!), decodeWidth: 220, alignment: const Alignment(0, -0.4))),
                  ),
                ),
              );
            },
          ),
        ),
      ],
      if (p.sizes.isNotEmpty)
        part(
          Column(key: _sizes, crossAxisAlignment: CrossAxisAlignment.start, children: [
            label(s.size, p.sizes.length == 1 && p.sizes.first.size == 'ONE' ? null : TextButton(onPressed: () => sizeGuide(context), child: Text(s.sizeGuide))),
            const SizedBox(height: 6),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final z in p.sizes)
                SizeChip(z,
                    selected: z.inStock && (_size == z.size || (p.sizes.length == 1)),
                    onTap: () => setState(() {
                          _size = z.size;
                          _asked = false;
                        })),
            ]),
            // Room for one line is kept, so nothing below moves when it is said.
            SizedBox(
              height: 28,
              child: Align(
                alignment: AlignmentDirectional.bottomStart,
                child: Semantics(
                  liveRegion: true,
                  child: _asked && _size == null
                      ? Text(s.chooseSize, style: const TextStyle(color: problem, fontWeight: FontWeight.w700, height: 1.4))
                      : (left != null && left > 0 && left <= lowStock ? Text(left == 1 ? s.lastOne : s.onlyLeft(left), style: const TextStyle(color: orange, fontWeight: FontWeight.w600, height: 1.4)) : null),
                ),
              ),
            ),
          ]),
        )
      else if (!p.stockKnown)
        part(Row(children: [Expanded(child: Text(s.noSizesYet, style: const TextStyle(color: problem))), TextButton(onPressed: app.shop.load, child: Text(s.tryAgain))])),
      if (fits != null)
        part(
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            label(s.fit),
            const SizedBox(height: 6),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final id in fits.ids) Choice(label: s.two(app.facts.fits[id]!), selected: fit == id, onTap: () => setState(() => _fit = id)),
            ]),
          ]),
          8,
        ),
      part(_details(p), 26),
      if (p.noExchange)
        part(Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const SportaIcon(SIcon.info, size: 20, color: orange), const SizedBox(width: 10), Expanded(child: Text(s.noExchange, style: const TextStyle(color: muted, height: 1.5)))]), 16),
      part(Promises(data: data, compact: true), 18),
      part(
          OutlinedButton(
            onPressed: () => app.open(whatsappWith(app.whatsapp, '${s.aboutProduct(p.name(s.ar))}\n${app.api.base}/product/${p.slug}')),
            style: OutlinedButton.styleFrom(minimumSize: const Size(double.infinity, 48)),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [const SportaIcon(SIcon.whatsapp, size: 20), const SizedBox(width: 10), Text(s.askShop)]),
          ),
          12),
      if (goes.isNotEmpty) ...[const SizedBox(height: 32), SectionTitle(s.goesWith), ProductRow(goes, from: 'with-${p.slug}')],
    ];
  }

  Widget _photos(ShopProduct p) {
    final AppScope(:app, :s) = AppScope.of(context);
    final size = MediaQuery.sizeOf(context);
    final height = (size.width * 1.25).clamp(300.0, size.height * 0.54);
    final small = p.card == null ? null : app.api.absolute(p.card!);
    final images = p.images.isEmpty ? <String?>[null] : <String?>[...p.images];
    // While the full photograph comes, the small one the list already showed stands in its place.
    Widget one(int i) {
      final full = images[i] == null ? null : app.api.absolute(images[i]!);
      return Stack(fit: StackFit.expand, children: [
        if (i == 0) Photo(small, decodeWidth: (MediaQuery.devicePixelRatioOf(context) * 240).round(), alignment: const Alignment(0, -0.6)),
        if (full != null && full != small) Photo(full, decodeWidth: 1400, alignment: const Alignment(0, -0.6), background: i == 0 ? Colors.transparent : plate),
      ]);
    }

    return SizedBox(
      height: height,
      child: Stack(children: [
        PageView.builder(
          key: ValueKey(p.slug),
          itemCount: images.length,
          onPageChanged: (i) => setState(() => _photo = i),
          itemBuilder: (_, i) {
            final picture = one(i);
            return Semantics(
              label: '${p.name(s.ar)}, ${s.photo(i + 1, images.length)}',
              button: images[i] != null,
              onTapHint: s.openPhoto,
              child: GestureDetector(
                onTap: images[i] == null ? null : () => Navigator.of(context).push(PageRouteBuilder(opaque: false, barrierColor: Colors.black, pageBuilder: (_, a, __) => FadeTransition(opacity: a, child: PhotoViewer(urls: [for (final u in p.images) app.api.absolute(u)], at: i, s: s)))),
                child: i == 0 && widget.heroTag != null && p.slug == widget.slug ? Hero(tag: widget.heroTag!, child: picture) : picture,
              ),
            );
          },
        ),
        if (images.length > 1)
          Positioned(
            bottom: 12,
            left: 0,
            right: 0,
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var i = 0; i < images.length; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  width: i == _photo ? 18 : 6,
                  height: 6,
                  decoration: BoxDecoration(color: i == _photo ? orange : const Color(0x73171A1E), borderRadius: BorderRadius.circular(3)),
                ),
            ]),
          ),
      ]),
    );
  }

  Widget _details(ShopProduct p) {
    final AppScope(:app, :s) = AppScope.of(context);
    final piece = app.facts.products[p.slug];
    final set = app.facts.collections[piece?.collection];
    final material = [
      for (final f in p.fabric)
        if (app.facts.materials[f.material] != null) '${s.two(app.facts.materials[f.material]!)}${f.percent == null ? '' : ' ${s.number(f.percent!)}${s.ar ? '٪' : '%'}'}'
    ].join(s.ar ? '، ' : ', ');
    final rows = [
      if (material.isNotEmpty) (s.material, material) else if (set != null) (s.material, s.two(set.fabric)),
      if (piece?.grams != null) (s.weight, s.grams(piece!.grams!)),
      if (set != null) (s.care, s.careText),
    ];
    final features = set?.features[piece?.garment] ?? const <Two>[];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(set == null ? s.details : '${p.brand(s.ar)} · ${s.two(set.name)}', style: heading(17, ar: s.ar)),
      if (p.desc(s.ar).isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(p.desc(s.ar), style: const TextStyle(color: muted, height: 1.6))),
      for (final f in features)
        Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Padding(padding: EdgeInsets.only(top: 3), child: SportaIcon(SIcon.check, size: 16, color: orange)), const SizedBox(width: 10), Expanded(child: Text(s.two(f), style: const TextStyle(height: 1.45)))]),
        ),
      if (rows.isNotEmpty) const SizedBox(height: 14),
      for (final (k, v) in rows)
        Container(
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: hairline))),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [SizedBox(width: 84, child: Text(k, style: const TextStyle(color: muted, height: 1.45))), Expanded(child: Text(v, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.45)))]),
        ),
    ]);
  }

  Widget _buy(ShopProduct p) {
    final s = AppScope.of(context).s;
    final unknown = !p.stockKnown;
    return DecoratedBox(
      decoration: const BoxDecoration(color: charcoal, border: Border(top: BorderSide(color: hairline))),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(gutter, 10, gutter, 10),
          child: FilledButton(
            onPressed: p.soldOut || unknown ? null : () => _add(p),
            style: FilledButton.styleFrom(minimumSize: const Size(double.infinity, 54), textStyle: null),
            child: Text(p.soldOut ? s.soldOut : '${s.addToBag} · ${s.money(p.price)}', textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, height: 1.3)),
          ),
        ),
      ),
    );
  }
}

Future<void> sizeGuide(BuildContext context) {
  final AppScope(:app, :s) = AppScope.of(context);
  return showModalBottomSheet<void>(
    context: context,
    useRootNavigator: true,
    isScrollControlled: true,
    builder: (_) => SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(s.sizeGuide, style: heading(19, ar: s.ar)),
          const SizedBox(height: 6),
          Text(s.sizeGuideNote, style: const TextStyle(color: muted, height: 1.5)),
          const SizedBox(height: 14),
          Table(
            defaultVerticalAlignment: TableCellVerticalAlignment.middle,
            children: [
              TableRow(children: [for (final h in [s.size, s.chest, s.waist, s.length]) Padding(padding: const EdgeInsets.symmetric(vertical: 10), child: Text(h, style: const TextStyle(color: muted)))]),
              for (final r in app.facts.sizeGuide)
                TableRow(decoration: const BoxDecoration(border: Border(top: BorderSide(color: hairline))), children: [
                  Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(r['size'] ?? '', style: const TextStyle(color: orange, fontWeight: FontWeight.w700))),
                  for (final k in ['chest', 'waist', 'length']) Text(r[k] ?? '', textDirection: TextDirection.ltr, textAlign: s.ar ? TextAlign.right : TextAlign.left, style: const TextStyle(fontWeight: FontWeight.w600)),
                ]),
            ],
          ),
        ]),
      ),
    ),
  );
}

/// The photographs over the whole screen: pinch or double tap to come closer, swipe for the next one, pull down or Close to leave.
class PhotoViewer extends StatefulWidget {
  const PhotoViewer({super.key, required this.urls, required this.at, required this.s});
  final List<String> urls;
  final int at;
  final S s;

  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  late final _pages = PageController(initialPage: widget.at);
  late final _zoom = [for (final _ in widget.urls) TransformationController()];
  late int _at = widget.at;
  bool _close = false; // the picture is zoomed in: a swipe moves it, not the page
  Offset _tap = Offset.zero;

  @override
  void dispose() {
    _pages.dispose();
    for (final z in _zoom) {
      z.dispose();
    }
    super.dispose();
  }

  void _read(int i) {
    final near = _zoom[i].value.getMaxScaleOnAxis() > 1.02;
    if (near != _close) setState(() => _close = near);
  }

  void _twice(int i) {
    const k = 2.6;
    _zoom[i].value = _close ? Matrix4.identity() : (Matrix4.identity()
      ..translateByDouble(-_tap.dx * (k - 1), -_tap.dy * (k - 1), 0, 1)
      ..scaleByDouble(k, k, 1, 1));
    _read(i);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.black,
        body: Stack(children: [
          PageView.builder(
            controller: _pages,
            physics: _close ? const NeverScrollableScrollPhysics() : const BouncingScrollPhysics(),
            itemCount: widget.urls.length,
            onPageChanged: (i) => setState(() => _at = i),
            itemBuilder: (_, i) => GestureDetector(
              onDoubleTapDown: (d) => _tap = d.localPosition,
              onDoubleTap: () => _twice(i),
              onVerticalDragEnd: _close ? null : (d) => (d.primaryVelocity ?? 0) > 500 ? Navigator.pop(context) : null,
              child: InteractiveViewer(
                transformationController: _zoom[i],
                maxScale: 5,
                onInteractionEnd: (_) => _read(i),
                child: Photo(widget.urls[i], fit: BoxFit.contain, background: Colors.black, label: widget.s.photo(i + 1, widget.urls.length)),
              ),
            ),
          ),
          SafeArea(
            child: Align(
              alignment: AlignmentDirectional.topEnd,
              child: Padding(padding: const EdgeInsets.all(8), child: RoundButton(SIcon.close, label: widget.s.closeWord, background: Colors.black54, onTap: () => Navigator.pop(context))),
            ),
          ),
          if (widget.urls.length > 1)
            SafeArea(child: Align(alignment: Alignment.bottomCenter, child: Padding(padding: const EdgeInsets.all(16), child: Text('${widget.s.number(_at + 1)} / ${widget.s.number(widget.urls.length)}', style: const TextStyle(color: Colors.white70))))),
        ]),
      );
}
