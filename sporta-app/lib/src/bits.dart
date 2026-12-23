import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';

import 'app_scope.dart';
import 'icon.dart';
import 'order.dart';
import 'palette.dart';
import 'photo.dart';
import 'product_screen.dart';
import 'shop.dart';
import 'shop_words.dart';
import 'strings.dart';

/// The page's side gutter, the same on every screen.
const gutter = 16.0;

/// Shrinks a little under the finger, as a touch does on an iPhone.
class Pressable extends StatefulWidget {
  const Pressable({super.key, required this.onTap, required this.child, this.label, this.selected, this.radius = 16});
  final VoidCallback? onTap;
  final Widget child;
  final String? label;
  final bool? selected;
  final double radius;

  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> {
  bool _down = false;
  void _set(bool v) {
    if (_down != v && mounted) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        enabled: widget.onTap != null,
        selected: widget.selected,
        label: widget.label,
        excludeSemantics: widget.label != null,
        onTap: widget.label != null ? widget.onTap : null,
        child: FocusableActionDetector(
          enabled: widget.onTap != null,
          mouseCursor: widget.onTap == null ? MouseCursor.defer : SystemMouseCursors.click,
          actions: {ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => widget.onTap?.call())},
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTapDown: (_) => _set(true),
            onTapUp: (_) => _set(false),
            onTapCancel: () => _set(false),
            onTap: widget.onTap,
            child: AnimatedScale(scale: _down && !MediaQuery.disableAnimationsOf(context) ? 0.97 : 1, duration: const Duration(milliseconds: 110), curve: Curves.easeOut, child: widget.child),
          ),
        ),
      );
}

/// A round button with one icon, 44 across at least.
class RoundButton extends StatelessWidget {
  const RoundButton(this.icon, {super.key, required this.label, required this.onTap, this.color, this.background, this.size = 44, this.iconSize = 22, this.mirror = false});
  final SIcon icon;
  final String label;
  final VoidCallback? onTap;
  final Color? color, background;
  final double size, iconSize;
  final bool mirror;

  @override
  Widget build(BuildContext context) => IconButton(
        tooltip: label,
        onPressed: onTap,
        style: IconButton.styleFrom(backgroundColor: background, minimumSize: Size.square(size), maximumSize: Size.square(size), padding: EdgeInsets.zero, tapTargetSize: MaterialTapTargetSize.shrinkWrap),
        icon: SportaIcon(icon, size: iconSize, color: color ?? Colors.white, mirror: mirror),
      );
}

/// A heading over a row of products, with the way to all of them.
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.onAll});
  final String text;
  final VoidCallback? onAll;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(gutter, 0, 6, 10),
      child: Row(children: [
        Expanded(child: Semantics(header: true, child: Text(text, style: heading(20, ar: s.ar)))),
        if (onAll != null)
          TextButton(
            onPressed: onAll,
            child: Row(mainAxisSize: MainAxisSize.min, children: [Text(s.viewAll), const SizedBox(width: 4), const SportaIcon(SIcon.chevronRight, size: 16, color: orange, mirror: true)]),
          ),
      ]),
    );
  }
}

/// What a product costs, and what it cost before a sale.
class Price extends StatelessWidget {
  const Price(this.p, {super.key, this.size = 15, this.showPercent = false});
  final ShopProduct p;
  final double size;
  final bool showPercent;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    final now = Text(s.money(p.price), style: TextStyle(color: p.soldOut ? muted : orange, fontWeight: FontWeight.w700, fontSize: size, height: 1.35));
    if (!p.onSale) return now;
    return Semantics(
      label: s.priceWas(s.money(p.listPrice), s.money(p.price)),
      excludeSemantics: true,
      child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
        now,
        Text(s.money(p.listPrice), style: TextStyle(color: Colors.white54, decoration: TextDecoration.lineThrough, decorationColor: Colors.white54, fontSize: size * 0.8, height: 1.35)),
        if (showPercent)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(color: orange, borderRadius: BorderRadius.circular(8)),
            child: Text(s.percentOff(p.percentOff!), textDirection: TextDirection.ltr, style: const TextStyle(color: charcoal, fontWeight: FontWeight.w700, fontSize: 12, height: 1.4)),
          ),
      ]),
    );
  }
}

void openProduct(BuildContext context, ShopProduct p, {String? tag}) {
  final scope = AppScope.of(context);
  scope.app.shelf.look(p.slug);
  Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => ProductScreen(slug: p.slug, heroTag: tag)));
}

/// Puts a product in the bag, in the garment's own cut unless another was chosen.
void addToBag(BuildContext context, ShopProduct p, {String? size, String? fit, bool quiet = false}) {
  final app = AppScope.of(context).app;
  final cut = fit ?? app.facts.fitsFor(slug: p.slug, category: p.category, nameEn: p.nameEn, ownerCut: p.fitCut)?.standard;
  putInBag(context, p.line(size: size, fit: cut), quiet: quiet);
}

/// Adds the line and says so, with the way to the bag. [quiet]: the screen shows it itself (in the chat the card says "In your bag",
/// and a bar would lie over the question box).
void putInBag(BuildContext context, CartLine line, {bool quiet = false}) {
  final AppScope(:app, :s) = AppScope.of(context);
  final fits = app.bag.add(line);
  fits ? HapticFeedback.mediumImpact() : HapticFeedback.heavyImpact();
  if (quiet && fits) {
    SemanticsService.sendAnnouncement(View.of(context), s.added, Directionality.of(context));
    return;
  }
  final messenger = ScaffoldMessenger.of(context);
  final pages = Navigator.of(context, rootNavigator: true);
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      duration: const Duration(seconds: 3),
      persist: false,
      content: Text(fits ? s.added : s.bagFull),
      action: SnackBarAction(
        label: s.viewBag,
        onPressed: () {
          messenger.hideCurrentSnackBar(); // it would lie over the way to the checkout
          app.go(pages, App.tabBag);
        },
      ),
    ));
}

/// One product in a grid or a row: its photograph with nothing on it (the owner's rule), then the maker, the name and the price.
class ProductTile extends StatelessWidget {
  const ProductTile(this.p, {super.key, required this.from});
  final ShopProduct p;

  /// Where the tile stands, so the same product in two rows is two places for the picture to fly from.
  final String from;

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    final tag = '$from/${p.slug}';
    final wide = MediaQuery.devicePixelRatioOf(context) * 240;
    final note = p.soldOut ? s.soldOut : (p.isNew ? s.newItem : null);
    return Pressable(
      onTap: () => openProduct(context, p, tag: tag),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: Hero(
              tag: tag,
              child: Opacity(
                opacity: p.soldOut ? 0.55 : 1,
                child: Photo(p.card == null ? null : app.api.absolute(p.card!), fallback: p.image == null ? null : app.api.absolute(p.image!), decodeWidth: wide.round(), alignment: const Alignment(0, -0.6)),
              ),
            ),
          ),
        ),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: Text(p.brand(s.ar), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: muted, fontSize: 12, height: 1.35))),
          if (note != null) Text(note, style: TextStyle(color: p.soldOut ? muted : orange, fontSize: 12, height: 1.35, fontWeight: FontWeight.w600)),
        ]),
        const SizedBox(height: 2),
        // Two lines are kept for the name, so the prices of a row stand level.
        SizedBox(
          height: 14 * (s.ar ? 1.5 : 1.35) * 2,
          child: Text(p.name(s.ar), maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14, height: s.ar ? 1.5 : 1.35)),
        ),
        SizedBox(
          height: 44,
          child: Row(children: [
            Expanded(child: Align(alignment: AlignmentDirectional.centerStart, child: Price(p))),
            if (!p.soldOut)
              Transform.translate(
                offset: Offset(Directionality.of(context) == TextDirection.rtl ? -4 : 4, 0),
                child: RoundButton(SIcon.plus, label: s.addNamed(p.name(s.ar)), color: orange, size: 44, iconSize: 22, onTap: () => quickAdd(context, p)),
              ),
          ]),
        ),
      ]),
    );
  }
}

/// How tall a tile of this width is: a 4 by 5 photograph and the words under it.
double tileHeight(double width, bool ar) => width * 1.25 + 10 + 16.2 + 2 + 14 * (ar ? 1.5 : 1.35) * 2 + 44;

/// A row of products that runs past the edge of the screen.
class ProductRow extends StatelessWidget {
  const ProductRow(this.products, {super.key, required this.from});
  final List<ShopProduct> products;
  final String from;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    final width = (MediaQuery.sizeOf(context).width * 0.42).clamp(148.0, 220.0);
    return SizedBox(
      height: tileHeight(width, s.ar),
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: gutter),
        itemCount: products.length,
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (_, i) => SizedBox(width: width, child: ProductTile(products[i], from: from)),
      ),
    );
  }
}

/// Adds from a tile. One size goes straight in; several open a small sheet to choose from.
Future<void> quickAdd(BuildContext context, ShopProduct p) async {
  final AppScope(:app, :s) = AppScope.of(context);
  if (p.stockKnown && p.sizes.isEmpty) return addToBag(context, p);
  if (p.sizes.length == 1 && p.open.length == 1) return addToBag(context, p, size: p.sizes.first.size);
  if (p.sizes.isEmpty) return openProduct(context, p); // the sizes are not known: the product page says so and asks again
  final size = await showModalBottomSheet<String>(
    context: context,
    useRootNavigator: true,
    isScrollControlled: true,
    builder: (sheet) => AppScope(
      app: app,
      s: s,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, gutter),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 64, height: 80, child: Photo(p.card == null ? null : app.api.absolute(p.card!), decodeWidth: 200, alignment: const Alignment(0, -0.6)))),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(p.name(s.ar), style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16, height: s.ar ? 1.5 : 1.35)),
                  const SizedBox(height: 4),
                  Price(p, size: 16),
                ]),
              ),
            ]),
            const SizedBox(height: 18),
            Text(s.chooseSize, style: const TextStyle(color: muted, fontWeight: FontWeight.w600)),
            const SizedBox(height: 10),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final z in p.sizes) SizeChip(z, selected: false, onTap: () => Navigator.pop(sheet, z.size)),
            ]),
          ]),
        ),
      ),
    ),
  );
  if (size != null && context.mounted) addToBag(context, p, size: size);
}

String sizeLabel(String size, S s) => size == 'ONE' ? s.oneSize : size;

/// One size to choose. A size that is gone is struck through and cannot be chosen.
class SizeChip extends StatelessWidget {
  const SizeChip(this.size, {super.key, required this.selected, required this.onTap});
  final SizeStock size;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    final open = size.inStock;
    return Choice(
      label: sizeLabel(size.size, s),
      spoken: open ? null : '${sizeLabel(size.size, s)}, ${s.soldOut}',
      selected: selected,
      struck: !open,
      onTap: open ? onTap : null,
    );
  }
}

/// A word to choose from a few: a size, a cut, a filter.
class Choice extends StatelessWidget {
  const Choice({super.key, required this.label, required this.selected, required this.onTap, this.struck = false, this.spoken});
  final String label;
  final String? spoken;
  final bool selected, struck;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Pressable(
        label: spoken ?? label,
        selected: selected,
        onTap: onTap == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                onTap!();
              },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 140),
          constraints: const BoxConstraints(minWidth: 52, minHeight: 46),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: selected ? orange : (struck ? Colors.transparent : surfaceHigh),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: selected ? orange : (struck ? Colors.white12 : Colors.white24)),
          ),
          child: Center(
            widthFactor: 1,
            heightFactor: 1,
            child: Text(label,
                style: TextStyle(
                    fontWeight: FontWeight.w700,
                    height: 1.3,
                    color: selected ? charcoal : (struck ? Colors.white54 : Colors.white),
                    decoration: struck ? TextDecoration.lineThrough : null,
                    decorationColor: Colors.white54)),
          ),
        ),
      );
}

/// A screen, or part of one, with nothing on it: why, and what to do.
class Empty extends StatelessWidget {
  const Empty({super.key, required this.icon, required this.title, required this.text, this.action, this.onAction, this.second, this.onSecond});
  final SIcon icon;
  final String title, text;
  final String? action, second;
  final VoidCallback? onAction, onSecond;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(32),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 88, height: 88, decoration: const BoxDecoration(color: surface, shape: BoxShape.circle), child: Center(child: SportaIcon(icon, size: 36, color: orange))),
          const SizedBox(height: 20),
          Text(title, textAlign: TextAlign.center, style: heading(20, ar: s.ar)),
          const SizedBox(height: 8),
          Text(text, textAlign: TextAlign.center, style: const TextStyle(color: muted, height: 1.55)),
          if (action != null) Padding(padding: const EdgeInsets.only(top: 20), child: FilledButton(onPressed: onAction, child: Text(action!))),
          if (second != null) Padding(padding: const EdgeInsets.only(top: 6), child: TextButton(onPressed: onSecond, child: Text(second!))),
        ]),
      ),
    );
  }
}

/// A plate that breathes while the shop is read for the first time.
class Waiting extends StatefulWidget {
  const Waiting({super.key, required this.child});
  final Widget child;

  @override
  State<Waiting> createState() => _WaitingState();
}

class _WaitingState extends State<Waiting> with SingleTickerProviderStateMixin {
  late final _breath = AnimationController(vsync: this, duration: const Duration(milliseconds: 900), lowerBound: 0.45, upperBound: 1);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    MediaQuery.disableAnimationsOf(context) ? _breath.value = 0.7 : _breath.repeat(reverse: true);
  }

  @override
  void dispose() {
    _breath.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(opacity: _breath, child: widget.child);
}

class Block extends StatelessWidget {
  const Block({super.key, this.width, this.height, this.radius = 16});
  final double? width, height;
  final double radius;
  @override
  Widget build(BuildContext context) => Container(width: width, height: height, decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(radius)));
}
