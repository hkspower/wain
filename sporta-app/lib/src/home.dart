import 'dart:async';

import 'package:flutter/material.dart';

import 'app_scope.dart';
import 'bits.dart';
import 'icon.dart';
import 'listing.dart';
import 'palette.dart';
import 'photo.dart';
import 'shop.dart';
import 'shop_words.dart';

/// The first screen: the owner's slides, the categories, what is new or on sale, the assistant, the brands and what the shop promises.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(children: [
          SizedBox(
            height: 56,
            child: Padding(
              padding: const EdgeInsetsDirectional.only(start: gutter, end: 6),
              child: Row(children: [
                Semantics(header: true, label: 'Sporta', image: true, excludeSemantics: true, child: Image.asset(assetPath('logo-white.png'), height: 30, filterQuality: FilterQuality.medium)),
                const Spacer(),
                RoundButton(SIcon.search, label: s.search, onTap: () => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => const Listing(focusSearch: true)))),
                TextButton(
                  onPressed: () => app.setLang(s.ar ? 'en' : 'ar'),
                  style: TextButton.styleFrom(foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(horizontal: 10)),
                  child: Text(s.switchLanguage),
                ),
              ]),
            ),
          ),
          Expanded(
            child: ListenableBuilder(
              listenable: Listenable.merge([app.shop, app.shelf]),
              builder: (context, _) {
                final data = app.shop.data;
                if (data == null) return FirstRead(shop: app.shop, child: const _WaitingHome());
                return RefreshIndicator(
                  color: orange,
                  backgroundColor: surfaceHigh,
                  onRefresh: app.shop.load,
                  child: ListView(
                    key: const PageStorageKey('home'),
                    physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                    padding: const EdgeInsets.only(bottom: 28),
                    children: _sections(context, data),
                  ),
                );
              },
            ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _sections(BuildContext context, ShopData data) {
    final AppScope(:app, :s) = AppScope.of(context);
    void page(Widget w) => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => w));
    final sale = [for (final p in data.products) if (p.onSale && !p.soldOut) p];
    final fresh = [for (final p in data.products) if (p.isNew && !p.soldOut) p];
    final seen = [for (final slug in app.shelf.seen) if (data[slug] != null) data[slug]!];
    final notice = data.notice;
    const space = SizedBox(height: 30);
    return [
      if (app.shop.failed && !app.shop.loading) _Strip(text: s.offlineBar, onTap: app.shop.load, icon: SIcon.wifiOff),
      if (notice != null) _Strip(text: s.ar ? (notice.text.ar.isEmpty ? notice.text.en : notice.text.ar) : (notice.text.en.isEmpty ? notice.text.ar : notice.text.en), onTap: notice.href.isEmpty ? null : () => follow(context, notice.href)),
      const SizedBox(height: 10),
      HeroSlides(data: data),
      space,
      SectionTitle(s.categoriesTitle),
      _Categories(data: data),
      if (sale.isNotEmpty) ...[space, SectionTitle(s.onSale, onAll: () => page(Listing(title: s.onSale, start: const Filter(sale: true)))), ProductRow(sale.take(10).toList(), from: 'sale')],
      if (fresh.length > 1) ...[space, SectionTitle(s.newIn), ProductRow(fresh.take(10).toList(), from: 'new')],
      space,
      SectionTitle(s.picks, onAll: () => app.tab.value = App.tabShop),
      ProductRow(picksOf(data), from: 'picks'),
      space,
      const _AskCard(),
      if (data.brands.length > 1) ...[
        space,
        SectionTitle(s.brandsTitle),
        SizedBox(
          height: 72,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: gutter),
            itemCount: data.brands.length,
            separatorBuilder: (_, __) => const SizedBox(width: 10),
            itemBuilder: (_, i) => BrandTile(data.brands[i], onTap: () => page(Listing(title: data.brands[i].name(s.ar), start: Filter(brand: data.brands[i].slug)))),
          ),
        ),
      ],
      if (seen.length > 1) ...[space, SectionTitle(s.seenTitle), ProductRow(seen, from: 'seen')],
      space,
      Promises(data: data),
    ];
  }
}

/// The products the home screen shows first: the owner's featured ones, else one colour of every piece the shop has, a different colour
/// each day.
List<ShopProduct> picksOf(ShopData data, {DateTime? today}) {
  final featured = [for (final p in data.products) if (p.featured && !p.soldOut) p]..sort((a, b) => a.featuredSort - b.featuredSort);
  if (featured.length > 3) return featured.take(12).toList();
  final day = (today ?? DateTime.now()).difference(DateTime(2026)).inDays;
  final pieces = <String, List<ShopProduct>>{};
  for (final p in data.products) {
    if (!p.soldOut && !p.featured) (pieces[p.piece] ??= []).add(p);
  }
  return [...featured, for (final colours in pieces.values) colours[day % colours.length]].take(12).toList();
}

class _Strip extends StatelessWidget {
  const _Strip({required this.text, this.onTap, this.icon});
  final String text;
  final VoidCallback? onTap;
  final SIcon? icon;

  @override
  Widget build(BuildContext context) => Pressable(
        label: text,
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 44),
          color: surface,
          padding: const EdgeInsets.symmetric(horizontal: gutter, vertical: 8),
          alignment: Alignment.center,
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            if (icon != null) Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: SportaIcon(icon!, size: 18, color: orange)),
            Flexible(child: Text(text, textAlign: TextAlign.center, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, height: 1.45))),
          ]),
        ),
      );
}

/// The owner's slides. They move by themselves only when the owner switched that on, and never when the phone is set to reduce motion.
class HeroSlides extends StatefulWidget {
  const HeroSlides({super.key, required this.data});
  final ShopData data;

  @override
  State<HeroSlides> createState() => _HeroSlidesState();
}

class _HeroSlidesState extends State<HeroSlides> {
  final _pages = PageController();
  Timer? _next;
  int _at = 0;

  int get _count => widget.data.slides.isEmpty ? 1 : widget.data.slides.length;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _plan();
  }

  @override
  void didUpdateWidget(HeroSlides old) {
    super.didUpdateWidget(old);
    if (_at >= _count) _at = 0;
    _plan();
  }

  void _plan() {
    _next?.cancel();
    if (!widget.data.autoplay || _count < 2 || MediaQuery.disableAnimationsOf(context) || !TickerMode.valuesOf(context).enabled) return;
    _next = Timer(Duration(milliseconds: (widget.data.slideSeconds * 1000).round()), () {
      if (!mounted || !_pages.hasClients) return;
      _pages.animateToPage((_at + 1) % _count, duration: const Duration(milliseconds: 520), curve: Curves.easeInOutCubic);
    });
  }

  @override
  void dispose() {
    _next?.cancel();
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    final size = MediaQuery.sizeOf(context);
    final height = (size.width * 1.12).clamp(340.0, size.height * 0.62);
    return Column(children: [
      SizedBox(
        height: height,
        child: Listener(
          onPointerDown: (_) => _next?.cancel(),
          onPointerUp: (_) => _plan(),
          child: PageView.builder(
            controller: _pages,
            itemCount: _count,
            onPageChanged: (i) {
              setState(() => _at = i);
              _plan();
            },
            itemBuilder: (_, i) => Padding(padding: const EdgeInsets.symmetric(horizontal: gutter), child: _SlideCard(widget.data.slides.isEmpty ? null : widget.data.slides[i])),
          ),
        ),
      ),
      if (_count > 1)
        Semantics(
          label: s.slide(_at + 1, _count),
          child: Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var i = 0; i < _count; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  width: i == _at ? 20 : 6,
                  height: 6,
                  decoration: BoxDecoration(color: i == _at ? orange : Colors.white30, borderRadius: BorderRadius.circular(3)),
                ),
            ]),
          ),
        ),
    ]);
  }
}

class _SlideCard extends StatelessWidget {
  const _SlideCard(this.slide);
  final Slide? slide;

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    final own = slide;
    final title = own?.title(s.ar) ?? (s.ar ? 'تُبنى بالحديد.' : 'Built by iron.');
    final sub = own?.sub(s.ar) ?? (s.ar ? 'تمارين ثقيلة ومعايير أعلى، وملابس تتحمّل معك كل رفعة.' : 'Heavy sessions, heavier standards, and gear that works as hard as you lift.');
    final cta = own == null || own.cta(s.ar).isEmpty ? s.startShopping : own.cta(s.ar);
    void go() => own == null || own.href.isEmpty ? app.tab.value = App.tabShop : follow(context, own.href);
    return Pressable(
      label: [title, sub, cta].where((t) => t.isNotEmpty).join('. '),
      onTap: go,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Stack(fit: StackFit.expand, children: [
          own == null
              ? Image.asset(assetPath('art/hero.webp'), fit: BoxFit.cover, alignment: const Alignment(0, -0.7))
              : Photo(app.api.absolute(own.image), alignment: Alignment(own.focalX * 2 - 1, own.focalY * 2 - 1), background: surface, decodeWidth: 2000),
          // The words stand on their own dark ground at the foot of the picture, never on the person in it.
          const DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, stops: [0.38, 0.68, 1], colors: [Color(0x00171A1E), Color(0xD9171A1E), Color(0xFF171A1E)]),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Column(mainAxisAlignment: MainAxisAlignment.end, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: heading(27, ar: s.ar)),
              if (sub.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(sub, style: const TextStyle(fontSize: 14.5, height: 1.5, color: Color(0xFFE6E9EE)))),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
                decoration: BoxDecoration(color: orange, borderRadius: BorderRadius.circular(14)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text(cta, style: const TextStyle(color: charcoal, fontWeight: FontWeight.w700, height: 1.3)),
                  const SizedBox(width: 8),
                  const SportaIcon(SIcon.arrowRight, size: 18, color: charcoal, mirror: true),
                ]),
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// The owner's categories, each with the shop's own artwork when there is one for it, else with a product of the category.
class _Categories extends StatelessWidget {
  const _Categories({required this.data});
  final ShopData data;

  static const _art = {'men': 'men', 'women': 'women', 'accessories': 'accessories', 'outerwear': 'outlet'};

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    final width = MediaQuery.sizeOf(context).width;
    final columns = width >= 600 ? 4 : 2;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: gutter),
      child: GridView(
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: columns, crossAxisSpacing: 12, mainAxisSpacing: 12, childAspectRatio: 0.98),
        children: [
          for (final c in data.categories)
            Pressable(
              label: c.name(s.ar),
              onTap: () => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => Listing(title: c.name(s.ar), start: Filter(category: c.slug)))),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: ColoredBox(
                  color: surface,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Expanded(
                      child: _art[c.slug] == null
                          ? Photo(() {
                              final p = data.products.where((p) => p.category == c.slug && p.card != null).firstOrNull;
                              return p == null ? null : app.api.absolute(p.card!);
                            }(), decodeWidth: 500, alignment: const Alignment(0, -0.6))
                          : Image.asset(assetPath('art/art-${_art[c.slug]}.webp'), fit: BoxFit.cover, alignment: Alignment.centerRight),
                    ),
                    SizedBox(
                      height: 46,
                      child: Padding(
                        padding: const EdgeInsetsDirectional.only(start: 14, end: 10),
                        child: Row(children: [
                          Expanded(child: Text(c.name(s.ar), maxLines: 1, overflow: TextOverflow.ellipsis, style: heading(14, ar: s.ar, weight: FontWeight.w600))),
                          const SportaIcon(SIcon.chevronRight, size: 16, color: orange, mirror: true),
                        ]),
                      ),
                    ),
                  ]),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// The way to the assistant, with questions that can be asked with one tap.
class _AskCard extends StatelessWidget {
  const _AskCard();

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: gutter),
      child: Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(22), border: Border.all(color: const Color(0x66FF7B17))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(width: 44, height: 44, decoration: BoxDecoration(color: orange, borderRadius: BorderRadius.circular(14)), child: const Center(child: SportaIcon(SIcon.ai, size: 24, color: charcoal))),
            const SizedBox(width: 12),
            Expanded(child: Text(s.askTitle, style: heading(18, ar: s.ar))),
          ]),
          const SizedBox(height: 10),
          Text(s.askText, style: const TextStyle(color: muted, height: 1.55)),
          const SizedBox(height: 14),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final q in s.starters.take(2)) OutlinedButton(onPressed: () => app.ask(context, q), style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44)), child: Text(q)),
            FilledButton(onPressed: () => app.ask(context, null), style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), child: Text(s.askButton)),
          ]),
        ]),
      ),
    );
  }
}

/// What the shop promises, read from the owner's own settings: a promise typed into the app would go stale.
class Promises extends StatelessWidget {
  const Promises({super.key, required this.data, this.compact = false});
  final ShopData data;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    final d = data.delivery;
    final lines = [
      (SIcon.truck, s.deliveryLine(s.money(d.feeFils / 1000))),
      if (d.freeOverFils > 0) (SIcon.gift, s.freeFrom(s.money(d.freeOverFils / 1000))),
      if (data.returnsOpen && data.returnDays > 0) (SIcon.returns, s.returnsLine(data.returnDays)),
      (SIcon.shield, s.authentic),
    ];
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: compact ? 0 : gutter),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
        child: Column(children: [
          for (final (icon, text) in lines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: Row(children: [SportaIcon(icon, size: 22, color: orange), const SizedBox(width: 14), Expanded(child: Text(text, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.45)))]),
            ),
        ]),
      ),
    );
  }
}

class _WaitingHome extends StatelessWidget {
  const _WaitingHome();
  @override
  Widget build(BuildContext context) => Waiting(
        child: ListView(physics: const NeverScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(gutter, 14, gutter, 0), children: const [
          Block(height: 420, radius: 22),
          SizedBox(height: 30),
          Row(children: [Expanded(child: Block(height: 170)), SizedBox(width: 12), Expanded(child: Block(height: 170))]),
        ]),
      );
}
