import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app_scope.dart';
import 'bits.dart';
import 'checkout.dart';
import 'icon.dart';
import 'order.dart';
import 'palette.dart';
import 'photo.dart';
import 'shop.dart';
import 'shop_words.dart';
import 'strings.dart';

/// What the shopper is about to order.
class BagScreen extends StatelessWidget {
  const BagScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return ListenableBuilder(
      listenable: Listenable.merge([app.bag, app.shop]),
      builder: (context, _) {
        final bag = app.bag;
        final data = app.shop.data;
        final stuck = bag.lines.any((l) => app.trouble(l, s) != null);
        return Scaffold(
          appBar: AppBar(title: Text(bag.isEmpty ? s.bag : '${s.bag} · ${s.items(bag.count)}')),
          body: bag.isEmpty
              ? Empty(icon: SIcon.bag, title: s.bagEmpty, text: s.bagEmptyText, action: s.startShopping, onAction: () => app.go(Navigator.of(context, rootNavigator: true), App.tabShop))
              : ListView(padding: const EdgeInsets.fromLTRB(gutter, 6, gutter, 24), physics: const BouncingScrollPhysics(), children: [
                  if (data != null && data.delivery.freeOverFils > 0) _FreeDelivery(goods: bag.subtotal, from: data.delivery.freeOverFils / 1000),
                  for (var i = 0; i < bag.lines.length; i++) _Line(i, key: ValueKey(bag.lines[i].key)),
                  const SizedBox(height: 6),
                  Text(s.deliveryLater, style: const TextStyle(color: muted, height: 1.5)),
                ]),
          bottomNavigationBar: bag.isEmpty
              ? null
              : Container(
                  decoration: const BoxDecoration(color: charcoal, border: Border(top: BorderSide(color: hairline))),
                  padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 12),
                  child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [
                      Expanded(child: Text(s.goods, style: const TextStyle(color: muted, height: 1.4))),
                      Text(s.money(bag.subtotal), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18, height: 1.4)),
                    ]),
                    const SizedBox(height: 10),
                    if (stuck) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(s.fixBag, style: const TextStyle(color: problem, fontWeight: FontWeight.w600, height: 1.4))),
                    FilledButton(
                      onPressed: stuck ? null : () => checkout(context),
                      style: FilledButton.styleFrom(minimumSize: const Size(double.infinity, 54)),
                      child: Text(s.checkout, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                    ),
                  ]),
                ),
        );
      },
    );
  }
}

class _FreeDelivery extends StatelessWidget {
  const _FreeDelivery({required this.goods, required this.from});
  final double goods, from;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    final reached = goods >= from;
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          SportaIcon(reached ? SIcon.checkCircle : SIcon.truck, size: 20, color: orange),
          const SizedBox(width: 10),
          Expanded(child: Text(reached ? s.freeReached : s.freeIn(s.money(from - goods)), style: const TextStyle(fontWeight: FontWeight.w600, height: 1.4))),
        ]),
        const SizedBox(height: 10),
        ClipRRect(
          borderRadius: BorderRadius.circular(3),
          child: TweenAnimationBuilder<double>(
            tween: Tween(end: (goods / from).clamp(0, 1).toDouble()),
            duration: Duration(milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 400),
            curve: Curves.easeOutCubic,
            builder: (_, v, __) => LinearProgressIndicator(value: v, minHeight: 6, color: orange, backgroundColor: surfaceHigh),
          ),
        ),
      ]),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.i, {super.key});
  final int i;

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    if (i >= app.bag.lines.length) return const SizedBox.shrink();
    final line = app.bag.lines[i];
    final trouble = app.trouble(line, s);
    final p = app.shop.data?[line.slug];
    final left = p?.size(line.size)?.left;
    final short = trouble == null && left != null && left < line.qty;
    void remove() {
      final messenger = ScaffoldMessenger.of(context);
      final gone = app.bag.removeAt(i);
      HapticFeedback.lightImpact();
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(duration: const Duration(seconds: 4), persist: false, content: Text(s.removed), action: SnackBarAction(label: s.undo, onPressed: () => app.bag.insert(i, gone))));
    }

    return Dismissible(
      key: ValueKey('swipe-${line.key}'),
      direction: DismissDirection.endToStart,
      onDismissed: (_) => remove(),
      background: Container(
        margin: const EdgeInsets.only(bottom: 12),
        alignment: AlignmentDirectional.centerEnd,
        padding: const EdgeInsets.symmetric(horizontal: 24),
        decoration: BoxDecoration(color: orange, borderRadius: BorderRadius.circular(18)),
        child: const SportaIcon(SIcon.trash, color: charcoal),
      ),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18), border: Border.all(color: trouble == null ? Colors.transparent : problem)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Pressable(
            label: line.title(s.ar),
            onTap: p == null ? null : () => openProduct(context, p),
            child: ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 84, height: 105, child: Photo(line.image == null ? null : app.api.absolute(line.image!), decodeWidth: 260, alignment: const Alignment(0, -0.6)))),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(line.title(s.ar), maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, height: s.ar ? 1.5 : 1.35)),
              const SizedBox(height: 2),
              Text(lineOptions(line, app, s), style: const TextStyle(color: muted, fontSize: 13, height: 1.45)),
              if (trouble != null)
                Text(trouble, style: const TextStyle(color: problem, fontSize: 13, fontWeight: FontWeight.w600, height: 1.4))
              else if (short)
                Text(s.lineLeft(left), style: const TextStyle(color: problem, fontSize: 13, fontWeight: FontWeight.w600, height: 1.4)),
              Row(children: [
                Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(s.money(line.price * line.qty), style: const TextStyle(color: orange, fontWeight: FontWeight.w700, height: 1.4)))),
                if (trouble == null) QtyStepper(qty: line.qty, most: left == null ? maxQty : left.clamp(1, maxQty), onSet: (n) => app.bag.setQty(i, n)),
                RoundButton(SIcon.trash, label: '${s.removeFromBag}: ${line.title(s.ar)}', iconSize: 18, size: 40, color: muted, onTap: remove),
              ]),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// "Size M · Slim fit", without what the line does not have.
String lineOptions(CartLine line, App app, S s) => [
      if (line.size != null) line.size == 'ONE' ? s.oneSize : '${s.size} ${line.size}',
      if (line.fit != null && app.facts.fits[line.fit] != null) s.two(app.facts.fits[line.fit]!),
    ].join(' · ');

class QtyStepper extends StatelessWidget {
  const QtyStepper({super.key, required this.qty, required this.onSet, this.most = maxQty});
  final int qty, most;
  final void Function(int) onSet;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    void go(int n) {
      HapticFeedback.selectionClick();
      onSet(n);
    }

    return Container(
      decoration: BoxDecoration(color: surfaceHigh, borderRadius: BorderRadius.circular(12)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        RoundButton(SIcon.minus, label: s.less, size: 40, iconSize: 16, color: qty > 1 ? Colors.white : Colors.white30, onTap: qty > 1 ? () => go(qty - 1) : null),
        Semantics(liveRegion: true, child: SizedBox(width: 22, child: Text(s.number(qty), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, height: 1.3)))),
        RoundButton(SIcon.plus, label: s.more, size: 40, iconSize: 16, color: qty < most ? Colors.white : Colors.white30, onTap: qty < most ? () => go(qty + 1) : null),
      ]),
    );
  }
}

/// Newer names, prices and pictures for what is in the bag, after the shop was read.
void freshenBag(Bag bag, ShopData? data) {
  if (data == null) return;
  bag.refresh((l) {
    final p = data[l.slug];
    return p == null ? null : l.copyWith(name: p.nameEn, nameAr: p.nameAr, price: p.price, image: p.card);
  });
}
