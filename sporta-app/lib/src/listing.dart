import 'package:flutter/material.dart';

import 'app_scope.dart';
import 'bits.dart';
import 'icon.dart';
import 'palette.dart';
import 'photo.dart';
import 'shop.dart';
import 'shop_words.dart';

/// Every product, or one category or brand of them: the search, the categories, the filters and the grid.
class Listing extends StatefulWidget {
  const Listing({super.key, this.start = const Filter(), this.title, this.tab = false, this.focusSearch = false});

  /// What the list opens with. A list opened on a brand or a category keeps to it.
  final Filter start;
  final String? title;

  /// The shop tab itself, not a page opened over it.
  final bool tab;
  final bool focusSearch;

  @override
  State<Listing> createState() => _ListingState();
}

class _ListingState extends State<Listing> {
  late Filter _filter = widget.start;
  final _box = TextEditingController();
  final _scroll = ScrollController();

  @override
  void dispose() {
    _box.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _set(Filter f) {
    setState(() => _filter = f);
    if (_scroll.hasClients && _scroll.offset > 160) _scroll.jumpTo(0);
  }

  void _clear() {
    _box.clear();
    _set(widget.start);
  }

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return Scaffold(
      appBar: widget.tab ? null : AppBar(title: Text(widget.title ?? s.shop)),
      body: SafeArea(
        bottom: false,
        child: ListenableBuilder(
          listenable: app.shop,
          builder: (context, _) {
            final data = app.shop.data;
            if (data == null) return FirstRead(shop: app.shop, child: const _WaitingGrid());
            final found = _filter.of(data, app.facts);
            final width = MediaQuery.sizeOf(context).width;
            final columns = width >= 900 ? 4 : (width >= 600 ? 3 : 2);
            final tile = (width - gutter * 2 - 12.0 * (columns - 1)) / columns;
            return RefreshIndicator(
              color: orange,
              backgroundColor: surfaceHigh,
              onRefresh: app.shop.load,
              child: CustomScrollView(
                controller: _scroll,
                keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                slivers: [
                  SliverToBoxAdapter(child: _search()),
                  if (widget.start.category == null) SliverToBoxAdapter(child: _categories(data)),
                  SliverToBoxAdapter(child: _bar(data, found.length)),
                  if (found.isEmpty)
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: Empty(
                        icon: SIcon.search,
                        title: s.nothingFound,
                        text: s.nothingFoundText,
                        action: s.askButton,
                        onAction: () => app.ask(context, _box.text.trim().isEmpty ? null : _box.text.trim()),
                        second: s.clearAll,
                        onSecond: _clear,
                      ),
                    )
                  else
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(gutter, 4, gutter, 28),
                      sliver: SliverGrid(
                        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: columns, crossAxisSpacing: 12, mainAxisSpacing: 14, mainAxisExtent: tileHeight(tile, s.ar)),
                        delegate: SliverChildBuilderDelegate((_, i) => ProductTile(found[i], key: ValueKey(found[i].slug), from: widget.tab ? 'shop' : 'list'), childCount: found.length),
                      ),
                    ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _search() {
    final s = AppScope.of(context).s;
    return Padding(
      padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 6),
      child: TextField(
        controller: _box,
        autofocus: widget.focusSearch,
        textInputAction: TextInputAction.search,
        onChanged: (v) => _set(_filter.copyWith(query: v)),
        style: const TextStyle(fontWeight: FontWeight.w600),
        decoration: InputDecoration(
          hintText: s.search,
          hintStyle: const TextStyle(color: muted, fontWeight: FontWeight.w400),
          filled: true,
          fillColor: surface,
          contentPadding: const EdgeInsets.symmetric(vertical: 14),
          prefixIcon: const Padding(padding: EdgeInsets.symmetric(horizontal: 12), child: SportaIcon(SIcon.search, size: 20, color: muted)),
          prefixIconConstraints: const BoxConstraints(minWidth: 44),
          suffixIcon: _box.text.isEmpty
              ? null
              : RoundButton(SIcon.close, label: s.clearSearch, iconSize: 18, color: muted, onTap: () {
                  _box.clear();
                  _set(_filter.copyWith(query: ''));
                }),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
        ),
      ),
    );
  }

  Widget _categories(ShopData data) {
    final s = AppScope.of(context).s;
    final all = [(null, s.all), for (final c in data.categories) (c.slug, c.name(s.ar))];
    return SizedBox(
      height: 58,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: gutter, vertical: 6),
        itemCount: all.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) => Choice(label: all[i].$2, selected: _filter.category == all[i].$1, onTap: () => _set(_filter.copyWith(category: () => all[i].$1))),
      ),
    );
  }

  Widget _bar(ShopData data, int found) {
    final s = AppScope.of(context).s;
    final on = _filter.chosen - (widget.start.brand == null ? 0 : 1);
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(gutter, 2, 8, 6),
      child: Row(children: [
        Expanded(child: Semantics(liveRegion: true, child: Text(s.pieces(found), style: const TextStyle(color: muted)))),
        TextButton(
          onPressed: () => _sheet(data),
          style: TextButton.styleFrom(foregroundColor: Colors.white),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            SportaIcon(SIcon.sliders, size: 18, color: on > 0 || _filter.sort != Sort.shop ? orange : Colors.white),
            const SizedBox(width: 8),
            Text(on > 0 ? '${s.filter} · ${s.number(on)}' : s.filter),
          ]),
        ),
      ]),
    );
  }

  Future<void> _sheet(ShopData data) async {
    final AppScope(:app, :s) = AppScope.of(context);
    final next = await showModalBottomSheet<Filter>(
      context: context,
      useRootNavigator: true,
      isScrollControlled: true,
      builder: (_) => AppScope(app: app, s: s, child: _FilterSheet(data: data, filter: _filter, base: widget.start)),
    );
    if (next != null) _set(next);
  }
}

class _FilterSheet extends StatefulWidget {
  const _FilterSheet({required this.data, required this.filter, required this.base});
  final ShopData data;
  final Filter filter, base;

  @override
  State<_FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<_FilterSheet> {
  late Filter f = widget.filter;

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    final sizes = {for (final p in widget.data.products) ...p.open.map((z) => z.size)};
    final ladder = [...app.facts.sizes.where(sizes.contains), if (sizes.contains('ONE')) 'ONE'];
    final anySale = widget.data.products.any((p) => p.onSale);
    Widget title(String t) => Padding(padding: const EdgeInsets.only(top: 18, bottom: 10), child: Text(t, style: heading(15, ar: s.ar)));
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.82),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Flexible(
            child: ListView(shrinkWrap: true, padding: const EdgeInsets.symmetric(horizontal: gutter), children: [
              title(s.sortTitle),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final (sort, word) in [(Sort.shop, s.sortShop), (Sort.priceUp, s.sortUp), (Sort.priceDown, s.sortDown)])
                  Choice(label: word, selected: f.sort == sort, onTap: () => setState(() => f = f.copyWith(sort: sort))),
              ]),
              if (widget.base.brand == null && widget.data.brands.length > 1) ...[
                title(s.brandTitle),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final b in widget.data.brands)
                    Choice(label: b.name(s.ar), selected: f.brand == b.slug, onTap: () => setState(() => f = f.copyWith(brand: () => f.brand == b.slug ? null : b.slug))),
                ]),
              ],
              if (ladder.isNotEmpty) ...[
                title(s.size),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final z in ladder)
                    Choice(
                        label: sizeLabel(z, s),
                        selected: f.sizes.contains(z),
                        onTap: () => setState(() => f = f.copyWith(sizes: f.sizes.contains(z) ? ({...f.sizes}..remove(z)) : {...f.sizes, z}))),
                ]),
              ],
              const SizedBox(height: 10),
              _switch(s.inStockOnly, f.inStock, (v) => f = f.copyWith(inStock: v)),
              if (anySale) _switch(s.saleOnly, f.sale, (v) => f = f.copyWith(sale: v)),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 12),
            child: Row(children: [
              OutlinedButton(
                onPressed: () => setState(() => f = widget.base.copyWith(query: f.query, category: () => f.category)),
                child: Text(s.clearAll),
              ),
              const SizedBox(width: 10),
              Expanded(child: FilledButton(onPressed: () => Navigator.pop(context, f), child: Text(s.show(f.of(widget.data, app.facts).length)))),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _switch(String label, bool on, void Function(bool) set) => SwitchListTile.adaptive(
        contentPadding: EdgeInsets.zero,
        value: on,
        activeTrackColor: orange,
        onChanged: (v) => setState(() => set(v)),
        title: Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
      );
}

/// Before the shop has ever answered on this phone: its place is held, or the reason it did not come is said.
class FirstRead extends StatelessWidget {
  const FirstRead({super.key, required this.shop, required this.child});
  final Shop shop;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    if (shop.failed && !shop.loading) return Empty(icon: SIcon.wifiOff, title: s.offlineTitle, text: s.offlineText, action: s.tryAgain, onAction: shop.load);
    return Semantics(label: s.loading, child: child);
  }
}

class _WaitingGrid extends StatelessWidget {
  const _WaitingGrid();
  @override
  Widget build(BuildContext context) => Waiting(
        child: GridView.count(
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(gutter, 74, gutter, 0),
          crossAxisCount: 2,
          crossAxisSpacing: 12,
          mainAxisSpacing: 14,
          childAspectRatio: 0.62,
          children: const [Block(), Block(), Block(), Block()],
        ),
      );
}

/// The pages a link of the shop can lead to inside the app: a slide's button, the announcement line. Anything else opens the website.
void follow(BuildContext context, String href) {
  final AppScope(:app, :s) = AppScope.of(context);
  final uri = Uri.tryParse(href);
  final data = app.shop.data;
  if (uri == null || data == null || href.isEmpty) return;
  void page(Widget w) => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => w));
  final parts = uri.pathSegments;
  final first = parts.isEmpty ? '' : parts.first;
  final own = !uri.hasScheme || uri.host.endsWith('sporta.com.kw');
  if (own && first == 'product' && parts.length > 1 && data[parts[1]] != null) return openProduct(context, data[parts[1]]!);
  if (own && first == 'shop') {
    final category = data.category(parts.length > 1 ? parts[1] : uri.queryParameters['category']);
    final brand = data.brand(uri.queryParameters['brand']);
    final sale = uri.queryParameters['sale'] == '1' && data.products.any((p) => p.onSale);
    if (category == null && brand == null && !sale) {
      app.tab.value = App.tabShop;
      return;
    }
    return page(Listing(title: brand?.name(s.ar) ?? category?.name(s.ar) ?? s.onSale, start: Filter(category: category?.slug, brand: brand?.slug, sale: sale)));
  }
  if (own && first == 'ai') return app.ask(context, null);
  if (own && first == 'cart') return app.showBag(context);
  app.open(uri.hasScheme ? href : app.api.absolute(href));
}

/// A brand on a light tile: the logos are made for one.
class BrandTile extends StatelessWidget {
  const BrandTile(this.brand, {super.key, required this.onTap, this.width = 132, this.height = 72});
  final ShopBrand brand;
  final VoidCallback onTap;
  final double width, height;

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return Pressable(
      label: brand.name(s.ar),
      onTap: onTap,
      child: Container(
        width: width,
        height: height,
        clipBehavior: Clip.antiAlias,
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
        child: brand.logo == null
            ? Center(child: Text(brand.name(s.ar), textAlign: TextAlign.center, style: heading(15, ar: s.ar, color: charcoal)))
            : Photo(app.api.absolute(brand.logo!), fit: BoxFit.contain, background: Colors.white),
      ),
    );
  }
}
