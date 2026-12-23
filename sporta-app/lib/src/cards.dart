import 'package:flutter/material.dart';

import 'api.dart';
import 'app_scope.dart';
import 'bits.dart';
import 'icon.dart';
import 'palette.dart';
import 'photo.dart';
import 'shop_words.dart';
import 'strings.dart';

/// One product the assistant found: its photograph and name lead to the product, a size puts it in the bag.
class AnswerCard extends StatelessWidget {
  const AnswerCard({super.key, required this.product, required this.strings, required this.onOpen, required this.onAdd, this.inBag = 0});

  final Product product;

  /// The words of the answer's own language, which may not be the app's.
  final S strings;
  final VoidCallback onOpen;
  final void Function(String? size) onAdd;
  final int inBag;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context).app;
    final p = product, s = strings;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Pressable(
          label: '${s.viewOnShop}: ${p.name}',
          onTap: onOpen,
          child: ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 92, height: 115, child: Photo(p.image == null ? null : app.api.absolute(p.image!), decodeWidth: 300, alignment: const Alignment(0, -0.6)))),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onOpen,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (p.brand != null) Text(p.brand!, style: const TextStyle(color: muted, fontSize: 12, height: 1.4)),
                Text(p.name, maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, height: s.ar ? 1.5 : 1.35)),
                const SizedBox(height: 2),
                Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Text(s.money(p.price), style: TextStyle(color: p.soldOut ? muted : orange, fontWeight: FontWeight.w700, height: 1.4)),
                  if (p.listPrice != null) Text(s.money(p.listPrice!), style: const TextStyle(color: Colors.white54, decoration: TextDecoration.lineThrough, fontSize: 13, height: 1.4)),
                ]),
              ]),
            ),
            if (p.soldOut)
              Text(s.soldOut, style: const TextStyle(color: muted, fontWeight: FontWeight.w600, height: 1.5))
            else
              ..._add(s),
            if (inBag > 0)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(mainAxisSize: MainAxisSize.min, children: [const SportaIcon(SIcon.check, size: 15, color: orange), const SizedBox(width: 6), Text('${s.inOrderBadge}${inBag > 1 ? ' · ${s.number(inBag)}' : ''}', style: const TextStyle(color: orange, fontWeight: FontWeight.w600, fontSize: 13))]),
              ),
          ]),
        ),
      ]),
    );
  }

  /// One button adds the single size (or the product, when it has no sizes). Several sizes: a chip for each, and a tap adds that size.
  List<Widget> _add(S s) {
    final sizes = product.sizes;
    if (sizes.length <= 1) {
      return [
        const SizedBox(height: 8),
        FilledButton(
          onPressed: () => onAdd(sizes.isEmpty ? null : sizes.first),
          style: FilledButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 14)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [const SportaIcon(SIcon.plus, size: 18, color: charcoal), const SizedBox(width: 8), Flexible(child: Text(s.addToOrder))]),
        ),
      ];
    }
    return [
      const SizedBox(height: 6),
      Text(s.pickSize, style: const TextStyle(color: muted, fontSize: 13, height: 1.4)),
      const SizedBox(height: 6),
      Wrap(spacing: 6, runSpacing: 6, children: [for (final z in sizes) Choice(label: sizeLabel(z, s), selected: false, onTap: () => onAdd(z))]),
    ];
  }
}

/// The status of one order, under the answer that found it.
class OrderCard extends StatelessWidget {
  const OrderCard({super.key, required this.order, required this.strings, required this.onOpen});

  final OrderStatus order;
  final S strings;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    Widget row(String label, String value) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(children: [Text(label, style: const TextStyle(color: muted)), const SizedBox(width: 16), Expanded(child: Text(value, textAlign: TextAlign.end, style: const TextStyle(fontWeight: FontWeight.w600)))]),
        );
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(order.track, textDirection: TextDirection.ltr, textAlign: strings.ar ? TextAlign.right : TextAlign.left, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, letterSpacing: 0.4)),
        const SizedBox(height: 8),
        row(strings.total, strings.money(order.amount)),
        row(strings.payment, order.paid ? strings.paid : strings.unpaid),
        row(strings.stageLabel, strings.stage(order.stage)),
        const SizedBox(height: 8),
        OutlinedButton(onPressed: onOpen, child: Text(strings.openOrder)),
      ]),
    );
  }
}
