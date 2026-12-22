import 'package:flutter/material.dart';

import 'api.dart';
import 'palette.dart';
import 'strings.dart';

/// One product the assistant found: its photo, price, sizes and an add-to-order action.
class ProductCard extends StatelessWidget {
  const ProductCard({
    super.key,
    required this.product,
    required this.strings,
    required this.imageUrl,
    required this.onOpen,
    required this.onAdd,
    this.inOrder = 0,
  });

  final Product product;
  final S strings;
  final String? imageUrl;
  final VoidCallback onOpen;
  final void Function(String? size) onAdd;
  final int inOrder;

  String _sizeLabel(String size, S s) => size == 'ONE' ? s.oneSize : size;

  @override
  Widget build(BuildContext context) {
    final p = product;
    final s = strings;
    final canAdd = !p.soldOut;
    return Card(
      color: surface,
      margin: const EdgeInsets.only(bottom: 10),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            InkWell(
              onTap: onOpen,
              borderRadius: BorderRadius.circular(12),
              child: Container(
                width: 96,
                height: 120,
                decoration: BoxDecoration(color: surfaceHigh, borderRadius: BorderRadius.circular(12)),
                clipBehavior: Clip.antiAlias,
                child: imageUrl == null
                    ? const Icon(Icons.checkroom, color: Colors.white24, size: 40)
                    : Image.network(imageUrl!, fit: BoxFit.contain,
                        errorBuilder: (_, __, ___) => const Icon(Icons.checkroom, color: Colors.white24, size: 40)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(p.name, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, height: 1.3)),
                const SizedBox(height: 6),
                Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Text(s.money(p.price), style: const TextStyle(color: orange, fontWeight: FontWeight.w900, fontSize: 16)),
                  if (p.listPrice != null)
                    Text(s.money(p.listPrice!), style: const TextStyle(color: Colors.white54, decoration: TextDecoration.lineThrough)),
                ]),
                if (p.brand != null) Text(p.brand!, style: const TextStyle(color: muted)),
                if (p.soldOut) Text(s.soldOut, style: const TextStyle(color: muted, fontWeight: FontWeight.w700)),
                if (inOrder > 0)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(s.inOrderBadge, style: const TextStyle(color: orange, fontWeight: FontWeight.w700)),
                  ),
              ]),
            ),
          ]),
          if (canAdd) ..._addActions(s),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: onOpen,
              style: TextButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: Colors.white70),
              child: Text(s.viewOnShop),
            ),
          ),
        ]),
      ),
    );
  }

  /// One button adds the single size (or the product, when it has no sizes). Several sizes: a chip for each, and a tap adds that size.
  List<Widget> _addActions(S s) {
    final p = product;
    if (p.sizes.length <= 1) {
      return [
        const SizedBox(height: 10),
        FilledButton.icon(
          onPressed: () => onAdd(p.sizes.isEmpty ? null : p.sizes.first),
          style: FilledButton.styleFrom(backgroundColor: orange, foregroundColor: charcoal, minimumSize: const Size(0, 44)),
          icon: const Icon(Icons.add_shopping_cart, size: 20),
          label: Text(s.addToOrder),
        ),
      ];
    }
    return [
      const SizedBox(height: 10),
      Text(s.pickSize, style: const TextStyle(color: muted, fontWeight: FontWeight.w700)),
      const SizedBox(height: 6),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final size in p.sizes)
          OutlinedButton(
            onPressed: () => onAdd(size),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(56, 44),
              foregroundColor: Colors.white,
              side: const BorderSide(color: Colors.white38),
            ),
            child: Text(_sizeLabel(size, s), style: const TextStyle(fontWeight: FontWeight.w800)),
          ),
      ]),
    ];
  }
}

class OrderCard extends StatelessWidget {
  const OrderCard({super.key, required this.order, required this.strings, required this.onOpen});

  final OrderStatus order;
  final S strings;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    Widget row(String label, String value) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(children: [
            Text(label, style: const TextStyle(color: muted)),
            const Spacer(),
            Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
        );
    return Card(
      color: surface,
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(order.track, textDirection: TextDirection.ltr, style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          row(strings.total, strings.money(order.amount)),
          row(strings.payment, order.paid ? strings.paid : strings.unpaid),
          row(strings.stageLabel, strings.stage(order.stage)),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(onPressed: onOpen, style: TextButton.styleFrom(minimumSize: const Size(0, 44)), child: Text(strings.openOrder)),
          ),
        ]),
      ),
    );
  }
}
